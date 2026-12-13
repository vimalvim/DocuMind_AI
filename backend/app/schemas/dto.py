from datetime import datetime, timezone
from typing import Any, Generic, TypeVar
from pydantic import BaseModel, EmailStr, Field

T = TypeVar("T")


class PaginationMeta(BaseModel):
    page: int
    limit: int
    total: int
    total_pages: int


class ApiMeta(BaseModel):
    request_id: str
    timestamp: str
    pagination: PaginationMeta | None = None


class ApiResponse(BaseModel, Generic[T]):
    success: bool = True
    data: T
    meta: ApiMeta


def build_meta(request_id: str, pagination: PaginationMeta | None = None) -> ApiMeta:
    return ApiMeta(
        request_id=request_id,
        timestamp=datetime.now(timezone.utc).isoformat(),
        pagination=pagination,
    )


class SignupRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserDto(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    created_at: datetime


class ChatRequest(BaseModel):
    query: str = Field(min_length=2, max_length=2000)
    conversation_id: str | None = None
    document_ids: list[str] | None = None
    top_k: int | None = Field(default=None, ge=1, le=10)
