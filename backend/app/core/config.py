from functools import lru_cache
import secrets
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "DocuMind AI"
    environment: str = "development"
    port: int = 8000

    # Database (MySQL 8 in Docker Compose; sqlite in unit tests via override)
    database_url: str = "mysql+pymysql://documind:documind@mysql:3306/documind"

    # Security
    jwt_secret: str = secrets.token_urlsafe(32)
    jwt_algorithm: str = "HS256"
    jwt_expires_minutes: int = 480

    # Storage & Ingestion
    storage_dir: str = "/data/uploads"
    max_upload_mb: int = 10
    chunk_size: int = 700
    chunk_overlap: int = 120

    # Retrieval & OpenSearch
    opensearch_url: str = "http://opensearch:9200"
    opensearch_index: str = "documind_chunks_v1"
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    retrieval_top_k: int = 5
    min_relevance_score: float = 0.18
    context_token_budget: int = 2400

    # LLM Provider (Groq free tier or local Ollama; transparent extractive fallback if unset)
    llm_provider: str = "none"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    ollama_base_url: str = ""
    ollama_model: str = "llama3.2"

    # Feature flags & Guardrails
    enable_strands_adapter: bool = False
    enable_guardrails_adapter: bool = False
    enable_pii_masking: bool = True
    enable_dev_demo: bool = True

    # Rate limits
    login_rate_limit_per_min: int = 10
    chat_rate_limit_per_min: int = 25


@lru_cache
def get_settings() -> Settings:
    return Settings()
