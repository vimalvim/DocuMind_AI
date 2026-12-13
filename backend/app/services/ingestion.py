from dataclasses import dataclass
import hashlib
from io import BytesIO
from pathlib import Path
import re
import uuid
from pypdf import PdfReader

ALLOWED_EXTENSIONS = {".pdf", ".txt"}
ALLOWED_MIMES = {"application/pdf", "text/plain", "application/octet-stream"}


class IngestionValidationError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


@dataclass
class ExtractedPage:
    page_number: int
    text: str


@dataclass
class ChunkPayload:
    id: str
    document_id: str
    user_id: str
    filename: str
    page_number: int
    chunk_index: int
    content: str
    token_estimate: int


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_upload(
    filename: str, content_type: str | None, data: bytes, max_upload_mb: int
) -> tuple[str, str, str]:
    safe_name = re.sub(r"[^\w.\- ]+", "_", Path(filename or "document.txt").name)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise IngestionValidationError(415, "UNSUPPORTED_FILE_TYPE", "Only PDF and TXT files are supported.")

    mime = (content_type or "").split(";")[0].strip().lower()
    if mime and mime not in ALLOWED_MIMES:
        raise IngestionValidationError(415, "UNSUPPORTED_MIME_TYPE", f"Unsupported MIME type: {mime}")

    max_bytes = max_upload_mb * 1024 * 1024
    if len(data) > max_bytes:
        raise IngestionValidationError(413, "FILE_TOO_LARGE", f"File exceeds {max_upload_mb} MB limit.")
    if len(data) == 0:
        raise IngestionValidationError(422, "EMPTY_FILE", "Uploaded file is empty.")

    if ext == ".pdf" and not data.startswith(b"%PDF-"):
        raise IngestionValidationError(422, "INVALID_PDF_HEADER", "File does not contain a valid PDF header.")

    canonical_mime = "application/pdf" if ext == ".pdf" else "text/plain"
    return safe_name, ext, canonical_mime


def extract_pages(data: bytes, extension: str) -> list[ExtractedPage]:
    if extension == ".txt":
        decoded = data.decode("utf-8", errors="strict").replace("\r\n", "\n").strip()
        if not decoded:
            raise IngestionValidationError(422, "NO_EXTRACTABLE_TEXT", "Text file contains no readable content.")
        raw_pages = decoded.split("\f") if "\f" in decoded else [decoded]
        pages = [ExtractedPage(i + 1, p.strip()) for i, p in enumerate(raw_pages) if p.strip()]
        if not pages:
            raise IngestionValidationError(422, "NO_EXTRACTABLE_TEXT", "No readable text found.")
        return pages

    try:
        reader = PdfReader(BytesIO(data))
        pages: list[ExtractedPage] = []
        for idx, page in enumerate(reader.pages):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append(ExtractedPage(idx + 1, text))
        if not pages:
            raise IngestionValidationError(422, "NO_EXTRACTABLE_TEXT", "No extractable text found in PDF.")
        return pages
    except IngestionValidationError:
        raise
    except Exception as exc:
        raise IngestionValidationError(422, "PDF_EXTRACTION_FAILED", "Failed to extract text from PDF.") from exc


def chunk_pages(
    pages: list[ExtractedPage],
    *,
    document_id: str,
    user_id: str,
    filename: str,
    chunk_size: int,
    chunk_overlap: int,
) -> list[ChunkPayload]:
    size = max(150, min(4000, chunk_size))
    overlap = max(0, min(size // 2, chunk_overlap))
    step = max(50, size - overlap)

    chunks: list[ChunkPayload] = []
    idx = 0

    for page in pages:
        clean = re.sub(r"\s+", " ", page.text).strip()
        if not clean:
            continue
        if len(clean) <= size:
            chunks.append(
                ChunkPayload(
                    id=str(uuid.uuid4()),
                    document_id=document_id,
                    user_id=user_id,
                    filename=filename,
                    page_number=page.page_number,
                    chunk_index=idx,
                    content=clean,
                    token_estimate=max(1, len(clean) // 4),
                )
            )
            idx += 1
            continue

        cursor = 0
        while cursor < len(clean):
            end = min(len(clean), cursor + size)
            if end < len(clean):
                space = clean.rfind(" ", cursor + size // 2, end)
                if space != -1:
                    end = space
            piece = clean[cursor:end].strip()
            if piece:
                chunks.append(
                    ChunkPayload(
                        id=str(uuid.uuid4()),
                        document_id=document_id,
                        user_id=user_id,
                        filename=filename,
                        page_number=page.page_number,
                        chunk_index=idx,
                        content=piece,
                        token_estimate=max(1, len(piece) // 4),
                    )
                )
                idx += 1
            if end >= len(clean):
                break
            next_cursor = max(cursor + 1, end - overlap)
            cursor = cursor + step if next_cursor <= cursor else next_cursor

    return chunks
