import json
import logging
from datetime import datetime, timezone


def get_safe_logger(name: str = "documind") -> logging.Logger:
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler()
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
    return logger


def log_safe_event(
    logger: logging.Logger,
    *,
    request_id: str,
    level: str,
    message: str,
    method: str | None = None,
    path: str | None = None,
    status: int | None = None,
    user_id: str | None = None,
    duration_ms: int | None = None,
) -> None:
    record = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "level": level,
        "request_id": request_id,
        "msg": message,
    }
    if method:
        record["method"] = method
    if path:
        record["path"] = path
    if status is not None:
        record["status"] = status
    if user_id:
        record["user_id"] = user_id
    if duration_ms is not None:
        record["duration_ms"] = duration_ms
    logger.info(json.dumps(record))
