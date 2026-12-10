"""Stores each converted document as `<id>.md` plus a `<id>.json` metadata sidecar,
and the latest generated quiz for it as `quizzes/<id>.json`."""

import logging
import re
import uuid
from datetime import datetime, timezone

from .config import get_settings
from .schemas import DocumentMeta, DocumentOut, QuizOut

log = logging.getLogger("app.storage")

_ID_RE = re.compile(r"^[0-9a-f]{32}$")


def _paths(doc_id: str):
    if not _ID_RE.match(doc_id):
        raise KeyError(doc_id)
    base = get_settings().documents_dir
    return base / f"{doc_id}.md", base / f"{doc_id}.json"


def save_document(filename: str, parser: str, markdown: str, duration_s: float | None = None) -> DocumentOut:
    doc_id = uuid.uuid4().hex
    meta = DocumentMeta(
        id=doc_id,
        filename=filename,
        parser=parser,
        created_at=datetime.now(timezone.utc),
        chars=len(markdown),
        duration_s=duration_s,
    )
    md_path, meta_path = _paths(doc_id)
    md_path.write_text(markdown, encoding="utf-8")
    meta_path.write_text(meta.model_dump_json(), encoding="utf-8")
    log.info("saved doc=%s file=%r parser=%s chars=%d path=%s", doc_id, filename, parser, len(markdown), md_path)
    return DocumentOut(**meta.model_dump(), markdown=markdown)


def get_document(doc_id: str) -> DocumentOut:
    md_path, meta_path = _paths(doc_id)
    if not md_path.exists() or not meta_path.exists():
        raise KeyError(doc_id)
    meta = DocumentMeta.model_validate_json(meta_path.read_text(encoding="utf-8"))
    return DocumentOut(**meta.model_dump(), markdown=md_path.read_text(encoding="utf-8"))


def list_documents() -> list[DocumentMeta]:
    docs = []
    for meta_path in get_settings().documents_dir.glob("*.json"):
        try:
            docs.append(DocumentMeta.model_validate_json(meta_path.read_text(encoding="utf-8")))
        except Exception:
            continue
    return sorted(docs, key=lambda d: d.created_at, reverse=True)


def delete_document(doc_id: str) -> None:
    md_path, meta_path = _paths(doc_id)
    if not meta_path.exists():
        raise KeyError(doc_id)
    md_path.unlink(missing_ok=True)
    meta_path.unlink(missing_ok=True)
    _quiz_path(doc_id).unlink(missing_ok=True)
    log.info("deleted doc=%s", doc_id)


def _quiz_path(doc_id: str):
    if not _ID_RE.match(doc_id):
        raise KeyError(doc_id)
    return get_settings().quizzes_dir / f"{doc_id}.json"


def save_quiz(quiz: QuizOut) -> None:
    """Keep only the latest quiz per document, overwriting any previous one."""
    path = _quiz_path(quiz.document_id)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(quiz.model_dump_json(), encoding="utf-8")
    tmp.replace(path)
    log.info("saved quiz doc=%s questions=%d path=%s", quiz.document_id, len(quiz.questions), path)


def get_quiz(doc_id: str) -> QuizOut:
    path = _quiz_path(doc_id)
    if not path.exists():
        raise KeyError(doc_id)
    return QuizOut.model_validate_json(path.read_text(encoding="utf-8"))
