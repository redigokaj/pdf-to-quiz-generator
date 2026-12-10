# PDF -> Quiz Generator: one image, one port.
#   docker build -t pdf-quiz .
#   docker run --rm -p 8888:8888 --env-file backend/.env -v pdf-quiz-data:/app/data pdf-quiz
# Then open http://localhost:8888

# ---------- Stage 1: build the React frontend ----------
FROM node:22-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Empty VITE_API_URL: the frontend calls /api on the same origin it is served from.
RUN VITE_API_URL= npm run build

# ---------- Stage 2: FastAPI backend that also serves the built frontend ----------
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HF_HOME=/opt/hf-cache \
    FRONTEND_DIST=/app/static

# Shared libraries used by Docling's image/OCR dependencies (OpenCV, RapidOCR).
RUN apt-get update \
    && apt-get install -y --no-install-recommends libglib2.0-0 libgl1 curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install CPU-only PyTorch first, so Docling doesn't pull in the multi-GB CUDA build.
RUN pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
COPY backend/requirements.txt .
RUN pip install -r requirements.txt

# Download Docling's layout, table and OCR models at build time, so the first
# conversion doesn't wait for downloads.
RUN python -c "from docling.document_converter import DocumentConverter; \
from docling.datamodel.base_models import InputFormat; \
DocumentConverter().initialize_pipeline(InputFormat.PDF)" \
    && chmod -R a+rX "$HF_HOME"

COPY backend/app ./app
COPY --from=frontend /frontend/dist ./static

# Run as a non-root user. Converted documents live in /app/data (mount a volume to keep them).
RUN useradd --create-home --uid 1000 appuser \
    && mkdir -p /app/data \
    && chown -R appuser:appuser /app/data
USER appuser
VOLUME ["/app/data"]

EXPOSE 8888
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
    CMD curl -fs http://localhost:8888/api/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8888"]
