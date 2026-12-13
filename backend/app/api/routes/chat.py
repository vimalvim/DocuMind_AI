from datetime import datetime, timezone
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_request_id
from app.core.config import Settings, get_settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db.models import Conversation, Document, Message, User
from app.db.session import get_db
from app.schemas.dto import ChatRequest, build_meta
from app.services.orchestrator import build_orchestrator
from app.services.vector_store import OpenSearchVectorStore

router = APIRouter(prefix="/api", tags=["Chat"])
chat_limiter = SlidingWindowRateLimiter(max_requests=25, window_seconds=60)


@router.post("/chat")
async def chat(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    request_id: str = Depends(get_request_id),
):
    allowed, retry_after = chat_limiter.check(f"chat:{current_user.id}")
    if not allowed:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(retry_after)},
            content={
                "success": False,
                "error": {
                    "code": "RATE_LIMIT_EXCEEDED",
                    "message": f"Chat rate limit reached. Retry after {retry_after} seconds.",
                },
                "meta": build_meta(request_id).model_dump(),
            },
        )

    conversation = None
    if payload.conversation_id:
        conversation = (
            db.query(Conversation)
            .filter(
                Conversation.id == payload.conversation_id,
                Conversation.user_id == current_user.id,
            )
            .first()
        )
        if not conversation:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "CONVERSATION_NOT_FOUND", "message": "Conversation not found."},
            )

    if payload.document_ids:
        owned_count = (
            db.query(Document)
            .filter(Document.user_id == current_user.id, Document.id.in_(payload.document_ids))
            .count()
        )
        if owned_count != len(set(payload.document_ids)):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "DOCUMENT_NOT_FOUND", "message": "One or more documents were not found."},
            )

    now = datetime.now(timezone.utc)
    if conversation is None:
        conversation = Conversation(
            id=str(uuid.uuid4()),
            user_id=current_user.id,
            title=payload.query[:72],
            created_at=now,
            updated_at=now,
        )
        db.add(conversation)
        db.flush()

    vector_store = OpenSearchVectorStore(settings)
    orchestrator = build_orchestrator(settings, vector_store)
    result = await orchestrator.run(
        db,
        user_id=current_user.id,
        query=payload.query,
        document_ids=payload.document_ids,
        top_k=payload.top_k,
    )

    user_msg = Message(
        id=str(uuid.uuid4()),
        conversation_id=conversation.id,
        user_id=current_user.id,
        role="user",
        content=payload.query,
        citations_json=[],
        tool_calls_json=[],
        created_at=datetime.now(timezone.utc),
    )
    assistant_msg = Message(
        id=str(uuid.uuid4()),
        conversation_id=conversation.id,
        user_id=current_user.id,
        role="assistant",
        content=result.answer,
        citations_json=result.citations,
        tool_calls_json=result.tool_calls,
        guardrail_report_json=result.guardrail_report,
        retrieval_mode=result.retrieval_mode,
        orchestrator=result.orchestrator,
        llm_provider=result.llm_provider,
        created_at=datetime.now(timezone.utc),
    )
    conversation.updated_at = assistant_msg.created_at
    db.add_all([user_msg, assistant_msg])
    db.commit()

    return {
        "success": True,
        "data": {
            "conversation_id": conversation.id,
            "message": {
                "id": assistant_msg.id,
                "conversation_id": assistant_msg.conversation_id,
                "user_id": assistant_msg.user_id,
                "role": assistant_msg.role,
                "content": assistant_msg.content,
                "citations": assistant_msg.citations_json,
                "tool_calls": assistant_msg.tool_calls_json,
                "guardrail_report": assistant_msg.guardrail_report_json,
                "retrieval_mode": assistant_msg.retrieval_mode,
                "orchestrator": assistant_msg.orchestrator,
                "llm_provider": assistant_msg.llm_provider,
                "created_at": assistant_msg.created_at.isoformat(),
            },
            "answer": result.answer,
            "citations": result.citations,
            "tool_calls": result.tool_calls,
            "guardrail_report": result.guardrail_report,
            "retrieval_mode": result.retrieval_mode,
            "orchestrator": result.orchestrator,
            "llm_provider": result.llm_provider,
        },
        "meta": build_meta(request_id).model_dump(),
    }
