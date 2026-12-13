import httpx

from app.core.config import Settings
from app.services.vector_store import RetrievedChunk


def build_extractive_fallback(query: str, chunks: list[RetrievedChunk], reason: str) -> str:
    lines = [f"Grounded Evidence Summary ({reason}):", ""]
    for chunk in chunks:
        excerpt = chunk.content[:260].strip()
        lines.append(f"• {excerpt} [{chunk.filename}, p. {chunk.page_number}]")
    lines.append("")
    lines.append(f"Verified against {len(chunks)} retrieved chunk(s) in your private workspace.")
    return "\n".join(lines)


async def generate_grounded_answer(
    *,
    settings: Settings,
    system_prompt: str,
    user_prompt: str,
    query: str,
    chunks: list[RetrievedChunk],
) -> tuple[str, str]:
    provider = settings.llm_provider.lower().strip()

    try:
        if provider == "groq" and settings.groq_api_key:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                    json={
                        "model": settings.groq_model,
                        "temperature": 0.1,
                        "max_tokens": 700,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                text = data["choices"][0]["message"]["content"].strip()
                return text, f"groq:{settings.groq_model}"

        if provider == "ollama" and settings.ollama_base_url:
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(
                    f"{settings.ollama_base_url.rstrip('/')}/api/chat",
                    json={
                        "model": settings.ollama_model,
                        "stream": False,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        "options": {"temperature": 0.1},
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                text = data["message"]["content"].strip()
                return text, f"ollama:{settings.ollama_model}"
    except Exception:
        return (
            build_extractive_fallback(
                query, chunks, "Configured LLM provider unavailable — returning retrieved excerpts"
            ),
            "evidence_extractive_fallback",
        )

    return (
        build_extractive_fallback(
            query, chunks, "No external LLM key configured — returning verified retrieved excerpts"
        ),
        "evidence_extractive_fallback",
    )
