"""Logging, with personal details and secrets masked before anything is written.

Health data never belongs in logs, but email addresses, one-time tokens and codes can slip
into messages and URLs (the access log records each request's path and query). Every
record passes through `Redact`, in the API and in the worker.
"""

import logging
import re

from app.core.config import get_settings

_EMAIL = re.compile(r"\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b")
_SECRET_PARAM = re.compile(
    r"(?i)\b(token|code|access_token|refresh_token|id_token|password|api_key|key)=([^&\s\"']+)"
)
_BEARER = re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]+")


def redact(text: str) -> str:
    text = _EMAIL.sub(r"\1***@\2", text)
    text = _SECRET_PARAM.sub(r"\1=[hidden]", text)
    return _BEARER.sub("Bearer [hidden]", text)


class Redact(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:
            return True
        clean = redact(message)
        if clean != message:
            record.msg, record.args = clean, None
        return True


def install_redaction() -> None:
    """Adds the filter to every handler that writes records, including uvicorn's and the
    Celery worker's, which keep their own handlers."""
    names = [None, "uvicorn", "uvicorn.access", "uvicorn.error", "celery", "celery.task"]
    for name in names:
        logger = logging.getLogger(name)
        if not any(isinstance(f, Redact) for f in logger.filters):
            logger.addFilter(Redact())
        for handler in logger.handlers:
            if not any(isinstance(f, Redact) for f in handler.filters):
                handler.addFilter(Redact())


def configure_logging() -> None:
    logging.basicConfig(
        level=get_settings().log_level.upper(),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    install_redaction()
