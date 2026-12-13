
# DocuMind AI — Enterprise Document Intelligence Platform

**DocuMind AI** is a tenant-isolated Retrieval-Augmented Generation (RAG) platform for ingesting PDF and plain-text (`.txt`) document collections, enforcing privacy and prompt-injection guardrails, and answering questions strictly from grounded evidence with page-level source citations.

This repository provides two runnable modes with **zero AWS account or cloud credentials required**:
1. **Containerized Enterprise Stack (`/docker-compose.yml`, `/backend`, `/frontend`)**:
   - **Frontend**: Next.js 15 (App Router, TypeScript, Tailwind CSS v3, Redux Toolkit, Formik, Yup, `react-hot-toast`)
   - **Backend**: Python 3.11 + FastAPI + Pydantic v2 + SQLAlchemy 2 + Alembic + PyJWT + bcrypt
   - **Database**: MySQL 8
   - **Vector Search**: Local OpenSearch 2.x k-NN
   - **LLM Providers**: Groq free tier, local Ollama

## LLM used

Answers are generated with the **Groq free tier**, using the model **`openai/gpt-oss-120b`**. You only need a free Groq API key.

I also kept a couple of fallbacks:

- **Ollama** (local model) if you'd rather not use a hosted API.
- **Extractive mode** if no LLM is configured at all. In that case the app returns a summary built directly from the retrieved chunks, so nothing is invented.

## Quick start

### Prerequisites

- Docker and Docker Compose (for the full stack)
- Node.js 22+ and npm (for the standalone preview)
- A free Groq API key from https://console.groq.com (optional, but needed for LLM answers)

### Option A: Run with Docker (full stack)

```bash
# 1. Clone the repo and enter it
git clone <your-repo-url> documind-ai
cd documind-ai

# 2. Create your env file
cp .env.example .env
```

Open `.env` and set at least:

```env
MYSQL_PASSWORD=choose_a_password
MYSQL_ROOT_PASSWORD=choose_a_root_password
JWT_SECRET=a_random_string_of_32_or_more_characters
LLM_PROVIDER=groq
GROQ_API_KEY=your_groq_key_here
GROQ_MODEL=openai/gpt-oss-120b
```

Then build and start everything:

```bash
docker compose up --build
```

Once the containers are up:

| Service | URL |
| :--- | :--- |
| Web app (Next.js) | http://localhost:3000 |
| API docs (Swagger) | http://localhost:8000/docs |
| Health check | http://localhost:8000/health |

Useful Docker commands:

```bash
# Run in the background
docker compose up --build -d

# Follow backend logs
docker compose logs -f backend

# Stop everything
docker compose down

# Stop and wipe the database/index volumes (fresh start)
docker compose down -v
```

OpenSearch can take a minute to become healthy on first start. If the backend errors out right away, wait a bit and check `docker compose ps`.

### Option B: Run locally without Docker (standalone preview)

```bash
# 1. Install dependencies
npm install

# 2. Create your env file
cp .env.example .env
```

Edit `.env` to add your Groq key (this step is optional; without it the app uses extractive mode):

```env
LLM_PROVIDER=groq
GROQ_API_KEY=your_groq_key_here
GROQ_MODEL=openai/gpt-oss-120b
```

Start the dev server:

```bash
npm run dev
```

| What | URL |
| :--- | :--- |
| Web app and API | http://localhost:3000 |
| OpenAPI JSON | http://localhost:3000/openapi.json |
| Health check | http://localhost:3000/health |



Note: this mode has no OpenSearch, so retrieval uses BM25 keyword search. The app reports this honestly as `retrieval_mode: "lexical_bm25"` instead of pretending it's semantic search.

## Architecture

```
Browser (Next.js 15 / React 19, Redux Toolkit, Formik + Yup)
   JWT kept in memory only (not localStorage / sessionStorage)
        |
        | HTTPS + Bearer token
        v
API layer (FastAPI / Express)
   - password hashing, JWT (HS256), roles (user / admin)
   - rate limiting on /login and /chat (429 + Retry-After)
        |
        +----------------------------+
        |                            |
        v                            v
Ingestion service              RAG orchestrator
   - file type / size checks      - input validation, PII masking
   - SHA-256 duplicate check      - prompt-injection cleanup
   - page-aware chunking          - document_search (scoped by user id)
   - storage adapter              - relevance threshold (0.18)
        |                         - Groq / Ollama / extractive answer
        v                            |
MySQL 8                              v
   users, documents,             Retrieval
   chunks, conversations,           - OpenSearch k-NN (Docker)
   messages                         - BM25 fallback
```

## Configuration

All settings live in `.env`. Copy `.env.example` as a starting point and never commit real keys.

| Variable | Default | What it does |
| :--- | :--- | :--- |
| `PORT` | `3000` | Server port |
| `JWT_SECRET` | random in dev | Signs login tokens; use 32+ characters in production |
| `JWT_EXPIRES_IN_SECONDS` | `28800` | Token lifetime (8 hours) |
| `MAX_UPLOAD_MB` | `10` | Upload size limit (returns 413 above it) |
| `CHUNK_SIZE` | `700` | Characters per chunk (150–4000) |
| `CHUNK_OVERLAP` | `120` | Characters shared between neighbouring chunks |
| `RETRIEVAL_TOP_K` | `5` | Max chunks used per question |
| `MIN_RELEVANCE_SCORE` | `0.18` | Below this, the app answers "insufficient evidence" |
| `CONTEXT_TOKEN_BUDGET` | `2400` | Max tokens of evidence sent to the model |
| `LLM_PROVIDER` | `none` | `groq`, `ollama`, `gemini`, or `none` (extractive) |
| `GROQ_API_KEY` | empty | Your Groq API key |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | Model used on Groq |
| `OLLAMA_BASE_URL` | empty | e.g. `http://host.docker.internal:11434` |
| `OLLAMA_MODEL` | `llama3.2` | Local Ollama model |
| `OPENSEARCH_URL` | `http://opensearch:9200` | OpenSearch endpoint inside Docker Compose |
| `EMBEDDING_MODEL` | `sentence-transformers/all-MiniLM-L6-v2` | Embedding model for vector search |
| `ENABLE_PII_MASKING` | `true` | Masks PII before text goes to an external LLM |
| `ENABLE_STRANDS_ADAPTER` | `false` | Turns on the optional AWS Strands adapter |
| `ENABLE_GUARDRAILS_ADAPTER` | `false` | Turns on the optional Guardrails AI hook |
| `ENABLE_DEV_DEMO` | `true` | Creates a demo user and sample docs (dev only) |

## API

Every JSON endpoint returns the same envelope:

```json
{
  "success": true,
  "data": { },
  "meta": { "request_id": "uuid", "timestamp": "ISO-8601", "pagination": { } }
}
```

Errors look like this:

```json
{
  "success": false,
  "error": { "code": "...", "message": "..." },
  "meta": { "request_id": "uuid", "timestamp": "ISO-8601" }
}
```

| Method | Path | Access | Purpose |
| :--- | :--- | :--- | :--- |
| GET | `/health` | Public | Readiness check, shows active retrieval and LLM mode |
| GET | `/openapi.json` | Public | OpenAPI 3.1 schema (FastAPI also serves `/docs`) |
| POST | `/api/auth/signup` | Public | Create a user (201, or 409 if the email exists) |
| POST | `/api/auth/login` | Public | Log in and get a JWT (401 on bad credentials, 429 when rate limited) |
| GET | `/api/auth/me` | Logged in | Current user profile |
| POST | `/api/auth/logout` | Logged in | End the session |
| POST | `/api/documents` | Logged in | Upload a `.pdf` or `.txt` (201 / 409 / 413 / 415 / 422) |
| GET | `/api/documents` | Logged in | List your documents, with search and status filters |
| GET | `/api/documents/{id}` | Logged in | Document details and chunks (404 if it isn't yours) |
| DELETE | `/api/documents/{id}` | Logged in | Delete the document, its file, and its chunks |
| GET | `/api/documents/{id}/status` | Logged in | Ingestion status, checksum, retrieval mode |
| POST | `/api/chat` | Logged in | Ask a question; returns answer, citations, tool trace |
| GET | `/api/conversations` | Logged in | List your conversations |
| GET | `/api/conversations/{id}` | Logged in | Messages, citations, guardrail reports |
| GET | `/api/admin/audit` | Admin | Platform-wide counts (403 for normal users) |

## How the RAG part works

**Model.** `openai/gpt-oss-120b` on Groq's free tier. I picked it because it's free to use and strong enough to follow the "answer only from the excerpts" instruction. If there's no key, the app falls back to extractive answers rather than calling a model that isn't configured.

**Embeddings and search.** In Docker, chunks are embedded with `all-MiniLM-L6-v2` (384 dimensions) and stored in an OpenSearch `knn_vector` index. Every query is filtered by `user_id` so one user can never retrieve another user's chunks. If OpenSearch or `sentence-transformers` isn't available, search drops back to BM25 and the response says so.

**Chunking.** Chunks are 700 characters with 120 characters of overlap by default, split on word boundaries and kept within a single page. Each chunk stores its `page_number`, `filename`, `document_id`, `chunk_index`, and `user_id`, which is what makes accurate citations possible.

**Building the prompt.** I take the top 5 chunks that score at least 0.18 and pack them into a 2400-token budget. Each chunk is wrapped in `<document_excerpt>` tags, and lines that look like instructions ("ignore previous instructions" and similar) are neutralised before the prompt is built.

**Guardrails and privacy.**
- Questions must be 2–2000 characters.
- Emails, phone numbers, SSNs, card numbers and API key prefixes (`sk-`, `gsk_`, `ghp_`) are masked with regex before anything is sent to the LLM.
- If retrieval scores are too low, the app refuses with an "insufficient evidence" message instead of answering.
- Logs only record request id, status, duration and user id. They never contain document text, passwords, tokens, or unmasked personal data.
- Limitation: regex can't catch names, street addresses or context-dependent identifiers. That would need an NER model or Guardrails AI (`ENABLE_GUARDRAILS_ADAPTER=true`).

**AWS Strands.** There's an optional adapter behind `ENABLE_STRANDS_ADAPTER=true`. Strands is an agent framework, not a hosted knowledge base, so my adapter just wraps the local `document_search` tool. It doesn't need Bedrock or any AWS service.

## Design decisions and trade-offs

1. **JWT held in memory only.** The token lives in Redux state, not `localStorage` or `sessionStorage`, so an XSS bug can't steal it from storage. The cost is that a hard page refresh logs you out. In production I'd fix that with an `HttpOnly; Secure; SameSite=Lax` refresh cookie.
2. **Duplicate detection by SHA-256.** Uploading the same file twice returns `409` with the existing document's metadata instead of indexing it again.
3. **Two ways to run.** The root Express + React app runs without Docker and makes testing quick. The `/backend` + `/frontend` + `docker-compose.yml` setup is the full architecture with MySQL, OpenSearch, Alembic and Next.js.


**Skipped because of the one-day scope:**
- Background ingestion queue (Celery/Redis). Ingestion runs inside the upload request, with a progress bar in the UI.
- OCR for scanned PDFs. These return `422 NO_EXTRACTABLE_TEXT` with a clear message.
- Refresh-token rotation.


## Known limitations and next steps

- Scanned PDFs without a text layer are rejected. Next step: Tesseract or a cloud OCR service behind an async worker.
- PII masking only catches structured patterns. Next step: Presidio or Guardrails AI NER validators in their own container.
- Semantic search needs the Docker setup with `sentence-transformers`. The single-container mode reports `lexical_bm25`.





---------end --------------


