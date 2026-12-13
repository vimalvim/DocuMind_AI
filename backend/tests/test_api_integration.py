from app.services.ingestion import ExtractedPage, chunk_pages


def _signup(client, email: str, name: str = "Test Analyst", password: str = "SecurePass1"):
    resp = client.post(
        "/api/auth/signup",
        json={"email": email, "full_name": name, "password": password},
    )
    assert resp.status_code == 201
    return resp.json()["data"]["access_token"]


def test_chunk_overlap_and_metadata():
    pages = [ExtractedPage(page_number=2, text=" ".join([f"word{i}" for i in range(180)]))]
    chunks = chunk_pages(
        pages,
        document_id="doc-1",
        user_id="user-1",
        filename="policy.txt",
        chunk_size=220,
        chunk_overlap=50,
    )
    assert len(chunks) >= 2
    assert all(c.page_number == 2 for c in chunks)
    assert all(c.filename == "policy.txt" for c in chunks)
    assert [c.chunk_index for c in chunks] == list(range(len(chunks)))


def test_tenant_isolation_and_rbac(client):
    token_a = _signup(client, "alice@example.com", "Alice")
    token_b = _signup(client, "bob@example.com", "Bob")

    upload = client.post(
        "/api/documents",
        headers={"Authorization": f"Bearer {token_a}"},
        files={"file": ("secret_a.txt", b"Project Orion budget is 4.2M USD.", "text/plain")},
    )
    assert upload.status_code == 201
    doc_id = upload.json()["data"]["document"]["id"]

    # User B cannot read or delete User A's document
    assert client.get(f"/api/documents/{doc_id}", headers={"Authorization": f"Bearer {token_b}"}).status_code == 404
    assert client.delete(f"/api/documents/{doc_id}", headers={"Authorization": f"Bearer {token_b}"}).status_code == 404

    # User B cannot retrieve User A's document via chat
    chat_b = client.post(
        "/api/chat",
        headers={"Authorization": f"Bearer {token_b}"},
        json={"query": "What is the Project Orion budget?"},
    )
    assert chat_b.status_code == 200
    assert chat_b.json()["data"]["guardrail_report"]["insufficient_evidence"] is True

    assert client.get("/api/admin/audit", headers={"Authorization": f"Bearer {token_a}"}).status_code == 403


def test_upload_validation_and_rag_citations(client):
    token = _signup(client, "carol@example.com", "Carol")

    bad_ext = client.post(
        "/api/documents",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("script.exe", b"binary", "application/octet-stream")},
    )
    assert bad_ext.status_code == 415

    empty = client.post(
        "/api/documents",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("empty.txt", b"   ", "text/plain")},
    )
    assert empty.status_code == 422

    content = b"Incident Response SLA requires Severity 1 escalation within 15 minutes."
    ok = client.post(
        "/api/documents",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("sla.txt", content, "text/plain")},
    )
    assert ok.status_code == 201

    dup = client.post(
        "/api/documents",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("sla_copy.txt", content, "text/plain")},
    )
    assert dup.status_code == 409

    grounded = client.post(
        "/api/chat",
        headers={"Authorization": f"Bearer {token}"},
        json={"query": "What is the Severity 1 escalation SLA?"},
    )
    assert grounded.status_code == 200
    data = grounded.json()["data"]
    assert data["guardrail_report"]["insufficient_evidence"] is False
    assert len(data["citations"]) >= 1
    assert data["citations"][0]["filename"] == "sla.txt"
