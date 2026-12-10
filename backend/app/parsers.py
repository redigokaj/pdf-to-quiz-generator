"""PDF -> Markdown converters. Both libraries are imported lazily so the API
starts quickly and still works if only one of them is installed."""

import logging
import tempfile
import threading
import time
from functools import lru_cache
from pathlib import Path

from .schemas import ParserName


log = logging.getLogger("app.convert")


class ParserUnavailable(RuntimeError):
    pass


@lru_cache
def _docling_converter():
    try:
        from docling.document_converter import DocumentConverter
    except ImportError as e:  # pragma: no cover
        raise ParserUnavailable("Docling is not installed (pip install docling)") from e
    log.info("docling: creating DocumentConverter (models load on first conversion)")
    return DocumentConverter()


# Docling's converter holds models in memory; serialize use of the shared instance.
_docling_lock = threading.Lock()


def _convert_docling(pdf_bytes: bytes, filename: str) -> str:
    converter = _docling_converter()
    suffix = Path(filename).suffix or ".pdf"
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / f"input{suffix}"
        path.write_bytes(pdf_bytes)
        wait = time.perf_counter()
        with _docling_lock:
            waited = time.perf_counter() - wait
            if waited > 0.5:
                log.info("docling: waited %.1fs for another conversion to finish", waited)
            start = time.perf_counter()
            result = converter.convert(path)
    markdown = result.document.export_to_markdown()
    log.info(
        "docling: status=%s pages=%d in %.2fs errors=%d",
        getattr(result.status, "value", result.status), result.document.num_pages(), time.perf_counter() - start, len(result.errors or []),
    )
    for err in result.errors or []:
        log.warning("docling: %s", err)
    return markdown


def _convert_liteparse(pdf_bytes: bytes, ocr: bool) -> str:
    try:
        from liteparse import LiteParse
    except ImportError as e:  # pragma: no cover
        raise ParserUnavailable("LiteParse is not installed (pip install liteparse)") from e
    parser = LiteParse(
        output_format="markdown",
        image_mode="off",
        ocr_enabled=ocr,
        quiet=True,
    )
    start = time.perf_counter()
    result = parser.parse(pdf_bytes)
    log.info("liteparse: pages=%s ocr=%s in %.2fs", result.total_pages, ocr, time.perf_counter() - start)
    return result.text


def convert_to_markdown(pdf_bytes: bytes, filename: str, parser: ParserName, ocr: bool = False) -> str:
    """Blocking conversion; call from a worker thread."""
    if parser == "docling":
        return _convert_docling(pdf_bytes, filename)
    if parser == "liteparse":
        return _convert_liteparse(pdf_bytes, ocr)
    raise ValueError(f"Unknown parser: {parser}")


def available_parsers() -> dict[str, bool]:
    import importlib.util

    return {
        "docling": importlib.util.find_spec("docling") is not None,
        "liteparse": importlib.util.find_spec("liteparse") is not None,
    }
