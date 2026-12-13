# DocuMind AI — System & RAG Architecture

## 1. High-Level Topology

```
+-------------------------------------------------------------------------+
|  Client Layer                                                           |
|  - Live Preview: React 19 + Redux Toolkit + Formik + Yup + Tailwind     |
|  - Docker Stack: Next.js 15 + MUI + Redux Toolkit + Formik + Yup        |
|  - Auth Hygiene: JWT stored strictly in JS memory (never localStorage)  |
+-----------------------------------+-------------------------------------+
                                    | HTTPS + Bearer JWT + X-Request-Id
                                    v
+-------------------------------------------------------------------------+
|  API & Security Gateway (Express / FastAPI)                             |
|  - Request-ID correlation & safe JSON logging (no PII/content/tokens)   |
|  - Password hashing: salted scrypt (Node) / bcrypt cost-12 (Python)     |
|  - JWT HS256 auth + RBAC (user vs admin)                                |
|  - Sliding-window rate limits on /login and /chat (429 + Retry-After)   |
+------------------+----------------------------------+-------------------+
                   |                                  |
                   v                                  v
+----------------------------------+  +-----------------------------------+
|  Document Ingestion Service      |  |  RAG Orchestrator & Guardrails    |
|  - Validates ext, MIME, header,  |  |  - Input length & type checks     |
|    size (413), non-empty (422)   |  |  - Regex PII masking + optional   |
|  - SHA-256 checksum dedupe (409) |  |    Guardrails AI adapter          |
|  - Page-by-page PDF/TXT parsing  |  |  - Prompt-injection neutralization|
|  - Configurable chunk_size &     |  |  - Tool: document_search(user_id) |
|    chunk_overlap segmentation    |  |  - Relevance threshold gate (0.18)  |
|  - StorageAdapter (local -> S3)  |  |  - Groq / Ollama / Extractive     |
+------------------+---------------+  +-----------------+-----------------+
                   |                                    |
                   v                                    v
+----------------------------------+  +-----------------------------------+
|  Relational Persistence (MySQL8) |  |  Vector & Lexical Search Layer    |
|  - users, documents,             |  |  - OpenSearch 2.x k-NN (384-dim   |
|    document_chunks,              |  |    all-MiniLM-L6-v2 embeddings)   |
|    conversations, messages       |  |  - Honest BM25 lexical fallback   |
+----------------------------------+  +-----------------------------------+
```

## 2. Data & Security Boundaries

1. **Tenant Ownership (`user_id`)**: Every document, chunk, vector index entry, conversation, and message is partitioned by the server-verified JWT `sub` claim. Client-supplied `user_id` values are never accepted. Cross-tenant resource lookups return `404` to avoid leaking existence.
2. **Role-Based Access Control (RBAC)**: Public registration always creates a standard `user` role. Administrative endpoints (`GET /api/admin/audit`) enforce `role === 'admin'` and return `403 Forbidden` for standard users.
3. **Ingestion Pipeline**:
   - Accepts `.pdf` (verified `%PDF-` magic header) and `.txt`.
   - Computes SHA-256 checksum per `(user_id, checksum)` for idempotent duplicate rejection (`409 Conflict`).
   - Splits extracted text per page with word-boundary snapping and configurable overlap, preserving `filename`, `page_number`, `document_id`, `chunk_index`, and `user_id`.
   - Persists raw blobs behind `StorageAdapter` with strict path-traversal confinement (`resolved.startsWith(baseDir + sep)`).
4. **Retrieval & Grounding**:
   - `document_search` executes strictly inside the authenticated user's scope.
   - Chunks are filtered by `MIN_RELEVANCE_SCORE` (`0.18`) and packed inside `CONTEXT_TOKEN_BUDGET` (`2400` tokens).
   - Retrieved chunks are wrapped in `<document_excerpt>` delimiters with embedded instruction lines neutralized.
   - If no chunk passes the relevance threshold, the orchestrator refuses to speculate and returns an explicit insufficient-evidence response.

## 3. Orchestration & Model Adapters

- **Local Pipeline (Default)**: Deterministic retrieval -> context assembly -> configured LLM (`groq`, `ollama`, or `gemini`) -> citation binding.
- **AWS Strands Adapter (`ENABLE_STRANDS_ADAPTER=true`)**: Wraps the agent tool loop using the Strands orchestration pattern without requiring AWS Bedrock or Knowledge Bases.
- **Transparent Evidence Fallback (`LLM_PROVIDER=none`)**: Returns verified extractive excerpts with exact `[filename, p. X]` citations when no external LLM key is configured.
