import logging
import time
import uuid
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles

from . import storage
from .config import get_settings
from .logging_config import human_size, request_id_var, setup_logging
from .parsers import ParserUnavailable, available_parsers, convert_to_markdown
from .quiz import QuizGenerationError, generate_quiz
from .schemas import DocumentMeta, DocumentOut, ParserName, QuizOut, QuizRequest

settings = get_settings()

_log_file = settings.log_file if settings.log_file and str(settings.log_file) not in ("", ".") else None
setup_logging(settings.log_level, _log_file)
log = logging.getLogger("app.http")
convert_log = logging.getLogger("app.convert")
quiz_log = logging.getLogger("app.quiz")



@asynccontextmanager
async def lifespan(_app: FastAPI):
    log.info(
        "startup model=%s groq_key=%s parsers=%s data_dir=%s log_level=%s log_file=%s llm_payloads=%s",
        settings.groq_model,
        "set" if settings.groq_api_key else "MISSING",
        available_parsers(),
        settings.data_dir.resolve(),
        settings.log_level,
        _log_file,
        settings.log_llm_payloads,
    )
    yield
    log.info("shutdown")


app = FastAPI(title="PDF to Quiz Generator", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Request-ID"],
)


@app.middleware("http")
async def request_logging(request: Request, call_next):
    """Give each request an id (reused from X-Request-ID if sent) and log method, path, status and timing."""
    if not request.url.path.startswith("/api"):
        return await call_next(request)  # static frontend files: no logging
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:8]
    token = request_id_var.set(rid)
    start = time.perf_counter()
    try:
        response = await call_next(request)
        elapsed = (time.perf_counter() - start) * 1000
        level = logging.DEBUG if request.url.path == "/api/health" else logging.INFO
        log.log(level, "%s %s -> %d in %.0f ms", request.method, request.url.path, response.status_code, elapsed)
        response.headers["X-Request-ID"] = rid
        return response
    except Exception:
        log.exception("%s %s crashed after %.0f ms", request.method, request.url.path, (time.perf_counter() - start) * 1000)
        raise
    finally:
        request_id_var.reset(token)


async def _read_upload(file: UploadFile) -> bytes:
    data = await file.read()
    if not data:
        raise HTTPException(400, "Uploaded file is empty")
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File exceeds {settings.max_upload_mb} MB")
    return data


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "parsers": available_parsers(),
        "groq_configured": bool(settings.groq_api_key),
        "model": settings.groq_model,
    }


@app.post("/api/convert", response_model=DocumentOut)
async def convert(
    file: UploadFile = File(...),
    parser: ParserName = Form("liteparse"),
    ocr: bool = Form(False),
):
    """Convert an uploaded PDF to Markdown with the chosen parser and store it."""
    filename = file.filename or "document.pdf"
    data = await _read_upload(file)
    convert_log.info(
        "upload received file=%r size=%s (%d bytes) content_type=%s parser=%s ocr=%s",
        filename, human_size(len(data)), len(data), file.content_type, parser, ocr,
    )
    if not data.startswith(b"%PDF"):
        convert_log.warning("rejected file=%r: not a PDF (starts with %r)", filename, data[:8])
        raise HTTPException(400, "Only PDF files can be converted")

    start = time.perf_counter()
    try:
        markdown = await run_in_threadpool(convert_to_markdown, data, filename, parser, ocr)
    except ParserUnavailable as e:
        convert_log.error("parser unavailable: %s", e)
        raise HTTPException(501, str(e))
    except Exception as e:
        convert_log.exception("%s failed on file=%r after %.2fs", parser, filename, time.perf_counter() - start)
        raise HTTPException(422, f"{parser} failed to convert the PDF: {e}")
    duration = round(time.perf_counter() - start, 2)

    convert_log.info(
        "converted file=%r parser=%s in %.2fs -> %d chars markdown (%s)",
        filename, parser, duration, len(markdown), human_size(len(markdown.encode("utf-8"))),
    )
    convert_log.debug("markdown preview:\n%s", markdown[:2000])
    if not markdown.strip():
        convert_log.warning("no text extracted from file=%r with %s (ocr=%s)", filename, parser, ocr)
        raise HTTPException(422, "No text could be extracted. If this is a scanned PDF, try enabling OCR or using Docling.")
    return storage.save_document(filename, parser, markdown, duration)


@app.post("/api/documents/upload", response_model=DocumentOut)
async def upload_markdown(file: UploadFile = File(...)):
    """Upload an existing Markdown file (e.g. one exported earlier) to quiz on."""
    data = await _read_upload(file)
    convert_log.info("markdown upload file=%r size=%s (%d bytes)", file.filename, human_size(len(data)), len(data))
    try:
        markdown = data.decode("utf-8")
    except UnicodeDecodeError:
        convert_log.warning("rejected markdown upload file=%r: not UTF-8", file.filename)
        raise HTTPException(400, "Markdown file must be UTF-8 text")
    return storage.save_document(file.filename or "document.md", "upload", markdown)


@app.get("/api/documents", response_model=list[DocumentMeta])
def list_documents():
    return storage.list_documents()


@app.get("/api/documents/{doc_id}", response_model=DocumentOut)
def get_document(doc_id: str):
    try:
        return storage.get_document(doc_id)
    except KeyError:
        raise HTTPException(404, "Document not found")


@app.get("/api/documents/{doc_id}/markdown", response_class=PlainTextResponse)
def download_markdown(doc_id: str):
    try:
        doc = storage.get_document(doc_id)
    except KeyError:
        raise HTTPException(404, "Document not found")
    name = Path(doc.filename).stem + ".md"
    ascii_name = name.encode("ascii", "ignore").decode().replace('"', "") or "document.md"
    return PlainTextResponse(
        doc.markdown,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}"},
    )


@app.delete("/api/documents/{doc_id}", status_code=204)
def delete_document(doc_id: str):
    try:
        storage.delete_document(doc_id)
    except KeyError:
        raise HTTPException(404, "Document not found")


@app.post("/api/quiz", response_model=QuizOut)
async def create_quiz(req: QuizRequest):
    try:
        doc = storage.get_document(req.document_id)
    except KeyError:
        quiz_log.warning("quiz requested for unknown document_id=%s", req.document_id)
        raise HTTPException(404, "Document not found")
    quiz_log.info(
        "quiz requested doc=%s file=%r chars=%d questions=%d difficulty=%s",
        doc.id, doc.filename, doc.chars, req.num_questions, req.difficulty,
    )
    try:
        model, questions = await generate_quiz(doc.markdown, req.num_questions, req.difficulty)
    except QuizGenerationError as e:
        quiz_log.warning("quiz generation failed doc=%s: %s", doc.id, e)
        raise HTTPException(400, str(e))
    except Exception as e:
        quiz_log.exception("Groq request failed doc=%s", doc.id)
        raise HTTPException(502, f"Groq request failed: {e}")
    quiz = QuizOut(
        document_id=doc.id,
        model=model,
        questions=questions,
        difficulty=req.difficulty,
        created_at=datetime.now(timezone.utc),
    )
    try:
        storage.save_quiz(quiz)
    except Exception:
        # The quiz is still returned; it just won't be available after switching documents.
        quiz_log.exception("failed to save quiz doc=%s", doc.id)
    return quiz


@app.get("/api/documents/{doc_id}/quiz", response_model=QuizOut)
def get_latest_quiz(doc_id: str):
    """The most recently generated quiz for a document, so it can be reopened without calling the LLM."""
    try:
        return storage.get_quiz(doc_id)
    except KeyError:
        raise HTTPException(404, "No quiz generated for this document yet")


# Serve the built frontend (single-container deployment). Mounted last so /api routes win.
if settings.frontend_dist and settings.frontend_dist.is_dir():
    app.mount("/", StaticFiles(directory=settings.frontend_dist, html=True), name="frontend")
