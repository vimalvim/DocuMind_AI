from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import get_request_id
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.schemas.dto import build_meta
from app.services.vector_store import OpenSearchVectorStore

router = APIRouter(tags=["Health"])


@router.get("/health")
def health(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    request_id: str = Depends(get_request_id),
):
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False

    vector_store = OpenSearchVectorStore(settings)
    return {
        "success": True,
        "data": {
            "status": "ok" if db_ok else "degraded",
            "service": "documind-fastapi",
            "database_connected": db_ok,
            "retrieval_mode": vector_store.active_mode,
            "orchestrator": "strands_agent_adapter" if settings.enable_strands_adapter else "local_rag_pipeline",
            "llm_provider": settings.llm_provider,
            "pii_masking_enabled": settings.enable_pii_masking,
            "defaults": {
                "chunk_size": settings.chunk_size,
                "chunk_overlap": settings.chunk_overlap,
                "max_upload_mb": settings.max_upload_mb,
            },
        },
        "meta": build_meta(request_id).model_dump(),
    }
