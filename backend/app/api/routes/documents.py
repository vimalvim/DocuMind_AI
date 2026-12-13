from datetime import datetime, timezone
import math
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_request_id
from app.core.config import Settings, get_settings
from app.db.models import Document, DocumentChunk, User
from app.db.session import get_db
from app.schemas.dto import PaginationMeta, build_meta
from app.services.ingestion import (
    IngestionValidationError,
    chunk_pages,
    compute_sha256,
    extract_pages,
    validate_upload,
)
from app.services.storage import LocalFileStorage
from app.services.vector_store import OpenSearchVectorStore

router = APIRouter(prefix="/api/documents", tags=["Documents"])


def serialize_doc(doc: Document) -> dict:
    return {
        "id": doc.id,
        "user_id": doc.user_id,
        "filename": doc.filename,
        "mime_type": doc.mime_type,
        "extension": doc.extension,
        "size_bytes": doc.size_bytes,
        "checksum_sha256": doc.checksum_sha256,
        "storage_key": doc.storage_key,
        "page_count": doc.page_count,
        "chunk_count": doc.chunk_count,
        "chunk_size": doc.chunk_size,
        "chunk_overlap": doc.chunk_overlap,
        "status": doc.status,
        "error_message": doc.error_message,
        "created_at": doc.created_at.isoformat(),
        "updated_at": doc.updated_at.isoformat(),
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    chunk_size: int | None = Form(default=None),
    chunk_overlap: int | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    request_id: str = Depends(get_request_id),
):
    eff_chunk_size = chunk_size if chunk_size is not None else settings.chunk_size
    eff_overlap = chunk_overlap if chunk_overlap is not None else settings.chunk_overlap

    if eff_chunk_size < 150 or eff_chunk_size > 4000:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "INVALID_CHUNK_SIZE", "message": "chunk_size must be between 150 and 4000."},
        )
    if eff_overlap < 0 or eff_overlap >= eff_chunk_size:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "INVALID_CHUNK_OVERLAP", "message": "chunk_overlap must be >= 0 and < chunk_size."},
        )

    raw_bytes = await file.read()
    try:
        safe_name, ext, mime = validate_upload(
            file.filename or "document.txt", file.content_type, raw_bytes, settings.max_upload_mb
        )
        checksum = compute_sha256(raw_bytes)
        existing = (
            db.query(Document)
            .filter(Document.user_id == current_user.id, Document.checksum_sha256 == checksum)
            .first()
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_DOCUMENT",
                    "message": f'This file was already ingested as "{existing.filename}".',
                },
            )

        pages = extract_pages(raw_bytes, ext)
        doc_id = str(uuid.uuid4())
        storage_key = f"{current_user.id}/{doc_id}-{safe_name}"
        storage = LocalFileStorage(settings.storage_dir)
        storage.save(storage_key, raw_bytes)

        chunk_payloads = chunk_pages(
            pages,
            document_id=doc_id,
            user_id=current_user.id,
            filename=safe_name,
            chunk_size=eff_chunk_size,
            chunk_overlap=eff_overlap,
        )

        now = datetime.now(timezone.utc)
        doc = Document(
            id=doc_id,
            user_id=current_user.id,
            filename=safe_name,
            mime_type=mime,
            extension=ext,
            size_bytes=len(raw_bytes),
            checksum_sha256=checksum,
            storage_key=storage_key,
            page_count=len(pages),
            chunk_count=len(chunk_payloads),
            chunk_size=eff_chunk_size,
            chunk_overlap=eff_overlap,
            status="indexed",
            error_message=None,
            created_at=now,
            updated_at=now,
        )
        db.add(doc)

        chunk_models = [
            DocumentChunk(
                id=c.id,
                document_id=c.document_id,
                user_id=c.user_id,
                filename=c.filename,
                page_number=c.page_number,
                chunk_index=c.chunk_index,
                content=c.content,
                token_estimate=c.token_estimate,
                created_at=now,
            )
            for c in chunk_payloads
        ]
        db.add_all(chunk_models)
        db.commit()
        db.refresh(doc)

        vector_store = OpenSearchVectorStore(settings)
        vector_store.index_chunks(chunk_models)

        return {
            "success": True,
            "data": {"document": serialize_doc(doc)},
            "meta": build_meta(request_id).model_dump(),
        }
    except IngestionValidationError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        ) from exc


@router.get("")
def list_documents(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=50),
    search: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request_id: str = Depends(get_request_id),
):
    query = db.query(Document).filter(Document.user_id == current_user.id)
    if status_filter and status_filter != "all":
        query = query.filter(Document.status == status_filter)
    if search and search.strip():
        query = query.filter(Document.filename.ilike(f"%{search.strip()}%"))

    total = query.count()
    items = (
        query.order_by(Document.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    total_pages = max(1, math.ceil(total / limit))
    pagination = PaginationMeta(page=page, limit=limit, total=total, total_pages=total_pages)
    return {
        "success": True,
        "data": {"documents": [serialize_doc(d) for d in items]},
        "meta": build_meta(request_id, pagination).model_dump(),
    }


@router.get("/{document_id}")
def get_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request_id: str = Depends(get_request_id),
):
    doc = (
        db.query(Document)
        .filter(Document.id == document_id, Document.user_id == current_user.id)
        .first()
    )
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "DOCUMENT_NOT_FOUND", "message": "Document not found."},
        )
    chunks = (
        db.query(DocumentChunk)
        .filter(DocumentChunk.document_id == doc.id, DocumentChunk.user_id == current_user.id)
        .order_by(DocumentChunk.chunk_index.asc())
        .all()
    )
    return {
        "success": True,
        "data": {
            "document": serialize_doc(doc),
            "chunks": [
                {
                    "id": c.id,
                    "document_id": c.document_id,
                    "user_id": c.user_id,
                    "filename": c.filename,
                    "page_number": c.page_number,
                    "chunk_index": c.chunk_index,
                    "content": c.content,
                    "token_estimate": c.token_estimate,
                    "created_at": c.created_at.isoformat(),
                }
                for c in chunks
            ],
        },
        "meta": build_meta(request_id).model_dump(),
    }


@router.get("/{document_id}/status")
def get_document_status(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    request_id: str = Depends(get_request_id),
):
    doc = (
        db.query(Document)
        .filter(Document.id == document_id, Document.user_id == current_user.id)
        .first()
    )
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "DOCUMENT_NOT_FOUND", "message": "Document not found."},
        )
    vector_store = OpenSearchVectorStore(settings)
    return {
        "success": True,
        "data": {
            "id": doc.id,
            "filename": doc.filename,
            "status": doc.status,
            "page_count": doc.page_count,
            "chunk_count": doc.chunk_count,
            "checksum_sha256": doc.checksum_sha256,
            "error_message": doc.error_message,
            "retrieval_mode": vector_store.active_mode,
            "updated_at": doc.updated_at.isoformat(),
        },
        "meta": build_meta(request_id).model_dump(),
    }


@router.delete("/{document_id}")
def delete_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    request_id: str = Depends(get_request_id),
):
    doc = (
        db.query(Document)
        .filter(Document.id == document_id, Document.user_id == current_user.id)
        .first()
    )
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "DOCUMENT_NOT_FOUND", "message": "Document not found."},
        )
    storage_key = doc.storage_key
    db.delete(doc)
    db.commit()

    LocalFileStorage(settings.storage_dir).delete(storage_key)
    OpenSearchVectorStore(settings).delete_document_vectors(current_user.id, document_id)

    return {
        "success": True,
        "data": {"deleted": True, "document_id": document_id},
        "meta": build_meta(request_id).model_dump(),
    }
