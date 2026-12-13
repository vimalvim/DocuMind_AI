import math
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_request_id
from app.db.models import Conversation, Message, User
from app.db.session import get_db
from app.schemas.dto import PaginationMeta, build_meta

router = APIRouter(prefix="/api/conversations", tags=["Conversations"])


@router.get("")
def list_conversations(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request_id: str = Depends(get_request_id),
):
    query = db.query(Conversation).filter(Conversation.user_id == current_user.id)
    total = query.count()
    items = (
        query.order_by(Conversation.updated_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    serialized = []
    for conv in items:
        msgs = (
            db.query(Message)
            .filter(Message.conversation_id == conv.id, Message.user_id == current_user.id)
            .order_by(Message.created_at.asc())
            .all()
        )
        last_preview = msgs[-1].content[:120] if msgs else ""
        serialized.append(
            {
                "id": conv.id,
                "user_id": conv.user_id,
                "title": conv.title,
                "created_at": conv.created_at.isoformat(),
                "updated_at": conv.updated_at.isoformat(),
                "message_count": len(msgs),
                "last_message_preview": last_preview,
            }
        )

    pagination = PaginationMeta(
        page=page, limit=limit, total=total, total_pages=max(1, math.ceil(total / limit))
    )
    return {
        "success": True,
        "data": {"conversations": serialized},
        "meta": build_meta(request_id, pagination).model_dump(),
    }


@router.get("/{conversation_id}")
def get_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request_id: str = Depends(get_request_id),
):
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
        .first()
    )
    if not conv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "CONVERSATION_NOT_FOUND", "message": "Conversation not found."},
        )
    msgs = (
        db.query(Message)
        .filter(Message.conversation_id == conv.id, Message.user_id == current_user.id)
        .order_by(Message.created_at.asc())
        .all()
    )
    return {
        "success": True,
        "data": {
            "conversation": {
                "id": conv.id,
                "user_id": conv.user_id,
                "title": conv.title,
                "created_at": conv.created_at.isoformat(),
                "updated_at": conv.updated_at.isoformat(),
            },
            "messages": [
                {
                    "id": m.id,
                    "conversation_id": m.conversation_id,
                    "user_id": m.user_id,
                    "role": m.role,
                    "content": m.content,
                    "citations": m.citations_json,
                    "tool_calls": m.tool_calls_json,
                    "guardrail_report": m.guardrail_report_json,
                    "retrieval_mode": m.retrieval_mode,
                    "orchestrator": m.orchestrator,
                    "llm_provider": m.llm_provider,
                    "created_at": m.created_at.isoformat(),
                }
                for m in msgs
            ],
        },
        "meta": build_meta(request_id).model_dump(),
    }
