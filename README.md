# DocuMind AI — Enterprise Document Intelligence Platform

DocuMind AI is a tenant-isolated Retrieval-Augmented Generation (RAG) platform for ingesting PDF and plain-text document collections, enforcing privacy and prompt-injection guardrails, and answering user questions strictly from grounded evidence with verifiable source citations.

This repository provides:
1. **Live Full-Stack Web Workspace (Root `/` — Vite + React 19 + Redux Toolkit + Formik/Yup + Tailwind + Express/TypeScript)** for zero-dependency immediate local preview and automated integration testing on port `3000`.
2. **Containerized Enterprise Reference Stack (`/docker-compose.yml`, `/backend` FastAPI + SQLAlchemy + Alembic + MySQL 8 + OpenSearch k-NN, `/frontend` Next.js 15 + MUI + Redux Toolkit + Formik/Yup + Tailwind)** for full multi-container deployment without any AWS account or cloud credentials.

---

## 1. One-Command Local Setup

### Option A: Containerized Enterprise Stack (MySQL 8 + OpenSearch + FastAPI + Next.js)
Requires Docker and Docker Compose (zero AWS credentials required):
```bash
cp .env.example .env
# Set MYSQL_PASSWORD and MYSQL_ROOT_PASSWORD in .env, and optionally GROQ_API_KEY
docker compose up --build
```
- Next.js UI: `http://localhost:3000`
- FastAPI OpenAPI Docs: `http://localhost:8000/docs`
- Health Check: `http://localhost:8000/health`

### Option B: Standalone Full-Stack Preview (Node 22 + Express + React)
```bash
npm install
npm run dev
```
- Web App & API: `http://localhost:3000`
- OpenAPI 3.1 JSON: `http://localhost:3000/openapi.json`
- Health Check: `http://localhost:3000/health`

---

## 2. Architecture Diagram

```
+-------------------------------------------------------------------------+
|  Browser Client (Next.js 15 / React 19 + Redux Toolkit + Formik + Yup)  |
|  - JWT held strictly in JS memory (never localStorage / sessionStorage) |
+-----------------------------------+-------------------------------------+
                                    | HTTPS / Bearer JWT + X-Request-Id
                                    v
+-------------------------------------------------------------------------+
|  API Gateway & Auth Layer (FastAPI / Express)                           |
|  - scrypt/bcrypt password hashing, HS256 JWT, RBAC (user vs admin)      |
|  - Sliding-window rate limiters (/login, /chat -> 429 + Retry-After)    |
+------------------+----------------------------------+-------------------+
                   |                                  |
                   v                                  v
+----------------------------------+  +-----------------------------------+
|  Ingestion & Storage Service     |  |  RAG Orchestrator & Guardrails    |
|  - MIME/ext/header/size checks   |  |  - Input validation & PII masking |
|  - SHA-256 checksum dedupe (409) |  |  - Prompt-injection neutralization|
|  - Page-aware overlap chunking   |  |  - document_search(user_id=sub)   |
|  - StorageAdapter (local -> S3)  |  |  - Relevance gate (>= 0.18)       |
+------------------+---------------+  |  - Groq / Ollama / Extractive     |
                   |                  +-----------------+-----------------+
                   v                                    |
+----------------------------------+                    v
|  Relational Store (MySQL 8)      |  +-----------------------------------+
|  - users, documents, chunks,     |  |  Vector & Lexical Retrieval       |
|    conversations, messages       |  |  - OpenSearch k-NN (Docker local) |
+----------------------------------+  |  - Honest BM25 lexical fallback   |
                                      +-----------------------------------+
```

---

## 3. Exact Environment Variables

See `/.env.example` for the full template. Never commit real credentials.

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP server port |
| `JWT_SECRET` | Ephemeral random in dev | HS256 JWT signing secret (set `>=32` chars in prod) |
| `JWT_EXPIRES_IN_SECONDS` | `28800` | JWT expiration window (8 hours) |
| `MAX_UPLOAD_MB` | `10` | Maximum allowed upload size (`413` above limit) |
| `CHUNK_SIZE` | `700` | Default character chunk size (150–4000) |
| `CHUNK_OVERLAP` | `120` | Default character overlap between chunks |
| `RETRIEVAL_TOP_K` | `5` | Maximum chunks assembled per query |
| `MIN_RELEVANCE_SCORE` | `0.18` | Minimum score below which insufficient-evidence triggers |
| `CONTEXT_TOKEN_BUDGET` | `2400` | Token ceiling for assembled prompt evidence |
| `LLM_PROVIDER` | `none` | `groq`, `ollama`, `gemini`, or `none` (extractive fallback) |
| `GROQ_API_KEY` | empty | Optional Groq free-tier API key |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Groq Llama model alias |
| `OLLAMA_BASE_URL` | empty | Optional local Ollama endpoint (`http://host.docker.internal:11434`) |
| `OLLAMA_MODEL` | `llama3.2` | Local Ollama model name |
| `OPENSEARCH_URL` | `http://opensearch:9200` | Local OpenSearch endpoint in Docker Compose |
| `EMBEDDING_MODEL` | `sentence-transformers/all-MiniLM-L6-v2` | Local dense embedding model for OpenSearch k-NN |
| `ENABLE_PII_MASKING` | `true` | Enables regex PII masking before outbound LLM calls |
| `ENABLE_STRANDS_ADAPTER` | `false` | Enables optional AWS Strands orchestration adapter |
| `ENABLE_GUARDRAILS_ADAPTER` | `false` | Enables optional Guardrails AI validation hook |
| `ENABLE_DEV_DEMO` | `true` | Enables dev-only sandbox user & sample docs (disabled in prod) |

---

## 4. API Documentation

All JSON endpoints return a consistent envelope:
```json
{
  "success": true,
  "data": { ... },
  "meta": { "request_id": "uuid", "timestamp": "ISO-8601", "pagination": { ... } }
}
```
Errors return `200/201/400/401/403/404/409/413/415/422/429/500` with `{ "success": false, "error": { "code", "message" }, "meta": { "request_id", "timestamp" } }`.

| Method | Path | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Readiness check + active retrieval/LLM/orchestrator adapters |
| `GET` | `/openapi.json` | Public | Live OpenAPI 3.1 schema (FastAPI also serves `/docs`) |
| `POST` | `/api/auth/signup` | Public | Register standard `user` account (`201`, `409` duplicate) |
| `POST` | `/api/auth/login` | Public | Authenticate & issue JWT (`401` invalid, `429` + `Retry-After`) |
| `GET` | `/api/auth/me` | Bearer JWT | Return authenticated user profile (`401` if invalid) |
| `POST` | `/api/auth/logout` | Bearer JWT | End session (`200`) |
| `POST` | `/api/documents` | Bearer JWT | Ingest `.pdf`/`.txt` with `chunk_size`/`chunk_overlap` (`201/409/413/415/422`) |
| `GET` | `/api/documents` | Bearer JWT | Paginated user-scoped document library (`search`, `status`) |
| `GET` | `/api/documents/{id}` | Bearer JWT | Document metadata + extracted chunks (`404` if not owned) |
| `DELETE` | `/api/documents/{id}` | Bearer JWT | Delete document, stored file, and chunks (`404` if not owned) |
| `GET` | `/api/documents/{id}/status` | Bearer JWT | Ingestion status, checksum, and retrieval mode |
| `POST` | `/api/chat` | Bearer JWT | Grounded RAG query (`429` + `Retry-After`, citations, tool trace) |
| `GET` | `/api/conversations` | Bearer JWT | Paginated user-scoped conversation list |
| `GET` | `/api/conversations/{id}` | Bearer JWT | Thread messages, citations, and guardrail reports |
| `GET` | `/api/admin/audit` | Admin Role | Aggregate platform counts (`403 Forbidden` for standard users) |

---

## 5. RAG Decisions & Architecture Rationale

- **Models & Provider Strategy**: Supports Groq free-tier Llama (`llama-3.3-70b-versatile`) or local Ollama (`llama3.2`) via environment variables. When no external LLM key is configured, the system explicitly falls back to a **Grounded Extractive Evidence Summary** from the retrieved chunks rather than hallucinating or calling an unconfigured model.
- **Embeddings & Vector DB**: The FastAPI stack uses `sentence-transformers/all-MiniLM-L6-v2` (384-dim) paired with a local Docker Compose OpenSearch 2.x `knn_vector` index filtered by `user_id`. When OpenSearch or `sentence-transformers` is unavailable (such as lightweight local testing), retrieval falls back to a **BM25 lexical retriever** and explicitly labels `retrieval_mode: "lexical_bm25"`—never falsely claiming lexical search is dense semantic vector search.
- **Chunking Strategy**: Configurable `chunk_size` (default `700` chars) and `chunk_overlap` (default `120` chars) with word-boundary snapping per page so every chunk preserves exact `page_number`, `filename`, `document_id`, `chunk_index`, and `user_id`.
- **Prompt & Context Management**: Top-`k` chunks (`k=5`) passing `MIN_RELEVANCE_SCORE` (`0.18`) are packed within `CONTEXT_TOKEN_BUDGET` (`2400` tokens). Retrieved text is wrapped inside `<document_excerpt>` delimiters, and imperative prompt-injection lines are neutralized before prompt assembly.
- **AWS Strands Orchestration Adapter**: Implemented behind `ENABLE_STRANDS_ADAPTER=true`. AWS Strands is an agent orchestration framework—not a hosted knowledge base—so the adapter wraps our local `document_search` tool execution without requiring AWS Bedrock or Knowledge Bases.
- **Guardrails & Privacy**:
  - Input length (`2–2000` chars) and type validation.
  - Regex PII masking for emails, phone numbers, SSNs, card numbers, and API key prefixes (`sk-`, `gsk_`, `ghp_`). **Honest limitation**: regex masking cannot reliably detect unstructured personal names, street addresses, or context-dependent identifiers without NER models or Guardrails AI (`ENABLE_GUARDRAILS_ADAPTER=true`).
  - Output grounding verification and automatic insufficient-evidence refusal when retrieval scores fall below threshold.
  - Safe structured logging records `request_id`, `status`, `duration_ms`, and `user_id` only—never raw document content, passwords, tokens, or unmasked PII.

---

## 6. Key Technical Decisions & Trade-Offs

1. **In-Memory JWT Storage on Client**: Stored JWT access tokens strictly in Redux Toolkit JS memory rather than `localStorage` or `sessionStorage` to eliminate XSS token theft risk, trading off automatic persistence across hard page reloads (solvable in production via `HttpOnly; Secure; SameSite=Lax` refresh cookies).
2. **SHA-256 Content Checksum Deduplication**: Duplicate uploads per user return `409 Conflict` with existing metadata instead of silently re-indexing identical blobs.
3. **Dual-Mode Runnable Architecture**: Root Express + React workspace guarantees immediate zero-Docker execution and fast CI verification, while `/backend` + `/frontend` + `/docker-compose.yml` provides the full MySQL 8 + OpenSearch + Alembic + Next.js enterprise topology.

---

## 7. Engineering Standards Followed & Skipped

- **Followed**: Typed DTOs (Pydantic v2 / Zod), service/repository boundaries, Alembic SQL migrations, strict tenant ownership (`req.user.id` / `current_user.id` never trusted from client), PBKDF2/`scrypt`/`bcrypt` password hashing, sliding-window rate limiting with `Retry-After`, OpenAPI documentation, path-traversal confinement in `LocalFileStorage`, and automated test coverage.
- **Intentionally Skipped for Local One-Day Scope**: Async Celery/Redis background ingestion queue (current ingestion runs synchronously in request with upload progress bar), OCR for scanned image-only PDFs (returns clear `422 NO_EXTRACTABLE_TEXT`), and production refresh-token rotation.

---

## 8. AI Coding Assistant Usage & Review Process

- Used AI coding assistance to scaffold modular service layers, Pydantic/Zod schemas, Formik/Yup validation, Docker Compose configuration, and test suites.
- Every generated security boundary (JWT verification, tenant `user_id` isolation, path traversal guards, PII masking, rate limiting, and OpenSearch filters) was reviewed and verified through automated tests.
- *[Developer Personal Reflection — add your own observations on prompts, debugging iterations, and architectural adjustments here.]*

---

## 9. Productionization on AWS / GCP / Azure

To promote this architecture to production:
1. **Compute & Ingress**: Deploy containers on ECS Fargate / Cloud Run / AKS behind an Application Load Balancer with TLS 1.3 and WAF rate limiting.
2. **Database & Object Storage**: Swap `LocalFileStorage` via the `StorageAdapter` interface to Amazon S3 / GCS / Azure Blob with SSE-KMS encryption; point `DATABASE_URL` to managed RDS MySQL 8 / Cloud SQL with Multi-AZ and PITR backups.
3. **Search & Secrets**: Point `OPENSEARCH_URL` to a VPC-private OpenSearch cluster with TLS and fine-grained IAM/RBAC; store `JWT_SECRET`, DB credentials, and LLM keys in Secrets Manager / KMS.
4. **Observability & Evaluation**: Ship structured JSON logs to OpenTelemetry / CloudWatch / Datadog, add RAGAS groundedness regression checks in CI, and complete an independent penetration test before go-live.

---

## 10. Known Limitations & Next Steps

- Scanned image-only PDFs without embedded text layers are rejected (`422`); next step is integrating Tesseract or cloud Document OCR behind an async worker queue.
- Regex PII masking only covers structured patterns; next step is enabling Presidio / Guardrails AI NER validators in a dedicated container.
- OpenSearch k-NN semantic search requires Docker Compose with `sentence-transformers` enabled; single-container mode transparently reports `lexical_bm25`.

---

## 11. Screenshot Capture Checklist

Run `node scripts/capture_screenshots.mjs` (requires Playwright) or capture manually:
1. `01_landing_page.png` — Public landing page hero & architecture overview
2. `02_signup_and_auth.png` — Formik + Yup validated Sign Up / Sign In screens
3. `03_document_library.png` — Document upload with configurable chunking & library table
4. `04_grounded_chat_citations.png` — Grounded RAG answer with clickable citations & tool trace
5. `05_insufficient_evidence.png` — Unrelated query triggering insufficient-evidence guard
6. `06_profile_rbac_openapi.png` — Profile, RBAC `403` check, and OpenAPI endpoint explorer
