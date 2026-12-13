# DocuMind AI — Setup & Run Commands

## Prerequisites
- **For Docker Enterprise Stack**: Docker & Docker Compose v2+ (zero AWS account or credentials required)
- **For Standalone Local Dev**: Node.js 20+ and npm 10+

---

## 1. One-Command Containerized Stack (MySQL 8 + OpenSearch + FastAPI + Next.js)

```bash
# 1. Copy environment template and configure local passwords / optional LLM keys
cp .env.example .env

# 2. Build and start MySQL 8, OpenSearch 2.x, FastAPI backend (with Alembic migrations), and Next.js frontend
docker compose up --build
```

Services started:
- **Next.js Frontend**: `http://localhost:3000`
- **FastAPI Backend & OpenAPI Swagger UI**: `http://localhost:8000/docs`
- **Health Check**: `http://localhost:8000/health`
- **OpenSearch Local Node**: `http://localhost:9200`
- **MySQL 8**: `localhost:3306`

To stop and remove containers:
```bash
docker compose down -v
```

---

## 2. Standalone Local Full-Stack Mode (Node.js + Express + React)

```bash
# 1. Install dependencies
npm install

# 2. Start full-stack dev server (Express API + Vite React UI on port 3000)
npm run dev
```

Open `http://localhost:3000`.
- OpenAPI 3.1 JSON: `http://localhost:3000/openapi.json`
- Health endpoint: `http://localhost:3000/health`

---

## 3. Verification, Build & Tests

```bash
# Run TypeScript unit and API integration tests (auth, RBAC, tenant isolation, chunking, uploads, guardrails)
npm test

# Typecheck
npm run lint

# Production frontend bundle
npm run build

# Verify Python backend syntax
python3 -m py_compile backend/app/main.py backend/app/core/*.py backend/app/db/*.py backend/app/schemas/*.py backend/app/services/*.py backend/app/api/*.py backend/app/api/routes/*.py

# Inside backend/ container (with Python deps installed):
pytest backend/tests
```

---

## 4. Optional Free-Tier LLM Configuration

### Groq Free Tier (Llama 3.3 70B)
In `.env`:
```env
LLM_PROVIDER=groq
GROQ_API_KEY=your_groq_key_here
GROQ_MODEL=llama-3.3-70b-versatile
```

### Local Ollama
In `.env`:
```env
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_MODEL=llama3.2
```

### No LLM Key Configured (Default Safe Mode)
Leave `LLM_PROVIDER=none`. DocuMind AI transparently returns verified extractive excerpts with page citations rather than hallucinating.
