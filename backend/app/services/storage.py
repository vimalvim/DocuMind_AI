from pathlib import Path
from typing import Protocol


class StorageAdapter(Protocol):
    def save(self, storage_key: str, data: bytes) -> str: ...
    def delete(self, storage_key: str) -> None: ...


class LocalFileStorage:
    """Local filesystem storage adapter designed to be swapped for S3/GCS/Blob in production."""

    def __init__(self, base_dir: str) -> None:
        self.base_dir = Path(base_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, storage_key: str) -> Path:
        clean_key = storage_key.lstrip("/")
        resolved = (self.base_dir / clean_key).resolve()
        if not str(resolved).startswith(str(self.base_dir) + "/"):
            raise ValueError("Invalid storage key path traversal attempt.")
        return resolved

    def save(self, storage_key: str, data: bytes) -> str:
        target = self._safe_path(storage_key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return storage_key

    def delete(self, storage_key: str) -> None:
        target = self._safe_path(storage_key)
        if target.exists():
            target.unlink()
