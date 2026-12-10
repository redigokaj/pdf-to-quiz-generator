"""Application logging built on the standard `logging` library.

All app loggers live under the "app" namespace (app.http, app.convert, app.quiz,
app.llm, app.storage). Each record carries the id of the HTTP request that
produced it, so one upload or quiz can be followed across modules:

    2026-11-19 20:15:02.114 INFO  [a1b2c3d4] app.llm: call done chunk=1/3 ...

Settings (env vars / backend/.env):
    LOG_LEVEL               INFO (DEBUG also logs markdown previews and per-question details)
    LOG_FILE                optional path; adds a rotating log file (10 MB x 5)
    LOG_LLM_PAYLOADS        true: log full LLM prompts and raw responses
    LOG_PAYLOAD_MAX_CHARS   truncate logged payloads to this many chars (0 = no limit)
"""

import contextvars
import logging
import logging.handlers
from pathlib import Path

request_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")

LOG_FORMAT = "%(asctime)s.%(msecs)03d %(levelname)-5s [%(request_id)s] %(name)s: %(message)s"
DATE_FORMAT = "%Y-%m-%d %H:%M:%S"

# Third-party loggers that are noisy at INFO/DEBUG.
_QUIET = ("httpx", "httpcore", "groq", "docling", "docling_core", "rapidocr", "RapidOCR", "PIL", "urllib3", "filelock", "huggingface_hub")


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_var.get()
        return True


def setup_logging(level: str = "INFO", log_file: Path | None = None) -> None:
    """Configure the "app" logger tree. Safe to call more than once (e.g. with --reload)."""
    app_logger = logging.getLogger("app")
    app_logger.setLevel(level.upper())
    app_logger.propagate = False  # keep separate from uvicorn's own logging config
    for h in list(app_logger.handlers):
        app_logger.removeHandler(h)
        h.close()

    formatter = logging.Formatter(LOG_FORMAT, DATE_FORMAT)
    handlers: list[logging.Handler] = [logging.StreamHandler()]
    if log_file:
        log_file.parent.mkdir(parents=True, exist_ok=True)
        handlers.append(logging.handlers.RotatingFileHandler(log_file, maxBytes=10 * 1024 * 1024, backupCount=5, encoding="utf-8"))
    for h in handlers:
        h.setFormatter(formatter)
        h.addFilter(RequestIdFilter())
        app_logger.addHandler(h)

    for name in _QUIET:
        logging.getLogger(name).setLevel(logging.WARNING)


def truncate(text: str, max_chars: int) -> str:
    if max_chars and len(text) > max_chars:
        return f"{text[:max_chars]}… [truncated, {len(text) - max_chars} more chars]"
    return text


def human_size(n: int) -> str:
    size = float(n)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024 or unit == "GB":
            return f"{size:.0f} {unit}" if unit == "B" else f"{size:.1f} {unit}"
        size /= 1024
    return f"{n} B"
