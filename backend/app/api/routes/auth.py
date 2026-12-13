import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_request_id, require_admin
from app.core.config import Settings, get_settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import create_access_token, hash_password, verify_password
from app.db.models import Document, DocumentChunk, User
from app.db.session import get_db
from app.schemas.dto import LoginRequest, SignupRequest, UserDto, build_meta

router = APIRouter(prefix="/api", tags=["Authentication"])
login_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60)


@router.post("/auth/signup", status_code=status.HTTP_201_CREATED)
def signup(
    payload: SignupRequest,
    request_id: str = Depends(get_request_id),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "EMAIL_ALREADY_EXISTS", "message": "Email is already registered."},
        )

    user = User(
        id=str(uuid.uuid4()),
        email=email,
        full_name=payload.full_name.strip(),
        role="user",
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email, user.role, settings)
    return {
        "success": True,
        "data": {
            "access_token": token,
            "token_type": "bearer",
            "expires_in": settings.jwt_expires_minutes * 60,
            "user": UserDto.model_validate(user, from_attributes=True).model_dump(),
        },
        "meta": build_meta(request_id).model_dump(),
    }


@router.post("/auth/login")
def login(
    payload: LoginRequest,
    request: Request,
    request_id: str = Depends(get_request_id),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    client_ip = request.client.host if request.client else "unknown"
    allowed, retry_after = login_limiter.check(f"login:{client_ip}")
    if not allowed:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(retry_after)},
            content={
                "success": False,
                "error": {
                    "code": "RATE_LIMIT_EXCEEDED",
                    "message": f"Too many login attempts. Retry after {retry_after} seconds.",
                },
                "meta": build_meta(request_id).model_dump(),
            },
        )

    user = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_CREDENTIALS", "message": "Invalid email or password."},
        )

    token = create_access_token(user.id, user.email, user.role, settings)
    return {
        "success": True,
        "data": {
            "access_token": token,
            "token_type": "bearer",
            "expires_in": settings.jwt_expires_minutes * 60,
            "user": UserDto.model_validate(user, from_attributes=True).model_dump(),
        },
        "meta": build_meta(request_id).model_dump(),
    }


@router.get("/auth/me")
def me(current_user: User = Depends(get_current_user), request_id: str = Depends(get_request_id)):
    return {
        "success": True,
        "data": {"user": UserDto.model_validate(current_user, from_attributes=True).model_dump()},
        "meta": build_meta(request_id).model_dump(),
    }


@router.post("/auth/logout")
def logout(
    _current_user: User = Depends(get_current_user),
    request_id: str = Depends(get_request_id),
):
    return {
        "success": True,
        "data": {"logged_out": True},
        "meta": build_meta(request_id).model_dump(),
    }


@router.get("/admin/audit")
def admin_audit(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    request_id: str = Depends(get_request_id),
):
    return {
        "success": True,
        "data": {
            "summary": {
                "total_users": db.query(User).count(),
                "total_documents": db.query(Document).count(),
                "total_chunks": db.query(DocumentChunk).count(),
            },
            "note": "Aggregate counts only. Raw document text and PII are never returned.",
        },
        "meta": build_meta(request_id).model_dump(),
    }
