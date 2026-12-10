# PDF → Quiz Generator

Turn a lecture PDF or a published paper into Markdown, then generate multiple-choice quiz questions from it.

- **Backend**: FastAPI. Converts PDFs with **Docling** or **LiteParse** (you pick in the UI) and generates questions with the **Groq** API.
- **Frontend**: React, Vite, Tailwind CSS v4.

```
backend/   FastAPI app (app/main.py, parsers.py, quiz.py, storage.py)
frontend/  React + Vite + Tailwind UI
run.sh     Build the frontend and run the backend on one port (no Docker image needed)
```

## How it works

1. **Convert**: upload a PDF and choose a parser. The backend converts it to Markdown and saves it as `backend/data/documents/<id>.md` (with a `.json` metadata file next to it). You can preview the Markdown (rendered or raw) and download the `.md`. You can also upload a `.md` file directly to skip conversion.
2. **Quiz**: pick the number of questions and a difficulty. The Markdown is split into heading-aligned chunks (about 12k characters each). Questions are divided among the chunks and generated in parallel with Groq in JSON mode, so every question comes from text the model actually saw. Each question has 4 options, the correct answer, an explanation, and a supporting quote from the document. Options are shuffled on the server so the correct answer isn't always in the same position.
3. **Take the quiz**: answer the questions, check your score, see explanations and quotes, retry, or export the quiz as JSON.

| Parser | Strengths |
|---|---|
| LiteParse | Very fast and lightweight (Rust core). Rebuilds headings, lists, and tables from the page layout. Optional OCR. |
| Docling | Uses ML layout and table-structure models. Better on complex papers and tables, but slower. The first run downloads its models. |

## Quick start with Docker

A single image builds the frontend and serves it from FastAPI, so the whole app runs on one port.

```bash
docker build -t pdf-quiz .
docker run --rm -p 8888:8888 --env-file backend/.env -v pdf-quiz-data:/app/data pdf-quiz
```

Open http://localhost:8888.

- The image uses CPU-only PyTorch, and Docling's models are downloaded during the build, so the first conversion is fast. The first build takes several minutes, and the image is a few GB.
- `--env-file backend/.env` passes your `GROQ_API_KEY` (and optionally `GROQ_MODEL`) to the container. `.env` files are excluded from the image by `.dockerignore`.
- `-v pdf-quiz-data:/app/data` keeps converted documents across restarts. Leave it out if you don't need that.

## Single-port run without building an image (`run.sh`)

If the backend is already set up (see [Backend](#backend) below: `backend/.venv` installed and `backend/.env` filled in), `run.sh` builds the frontend and starts the backend so that one port serves both the UI and the API. Run it from the project root:

```bash
./run.sh              # http://localhost:8888
PORT=9000 ./run.sh    # use a different port
```

The backend listens on `0.0.0.0:8888`. It serves the built frontend at `/` and the API at `/api`, so you can open http://localhost:8888 from the host even when this runs inside a container with port 8888 published.

What the script does:

1. **Builds the frontend in a separate copy.** `frontend/` may be shared with another OS (for example, a Mac host mounting the folder into a Linux container), and then `frontend/node_modules` holds native binaries for the wrong platform (rollup, esbuild, Tailwind's oxide), so `vite build` fails in place. The script copies the frontend source, without `node_modules` and `dist`, to `~/.cache/pdf-quiz-frontend-build`. To use a different folder, set `FRONTEND_BUILD_DIR`. It runs `npm ci` there only when `package-lock.json` has changed, then builds into `frontend/dist`. Your own `frontend/node_modules` is never touched, so `npm run dev` on the host keeps working.
2. **Builds with an empty `VITE_API_URL`.** The UI calls `/api` on the same address it is served from, so no proxy or CORS setup is needed.
3. **Starts the backend.** It runs `uvicorn app.main:app --host 0.0.0.0 --port $PORT` from `backend/.venv` with `FRONTEND_DIST=frontend/dist`, which tells FastAPI to serve the built UI at `/`.

This serves a built copy of the frontend, so after changing frontend code you need to rerun `./run.sh`. For live reload while you edit, use `npm run dev` instead (see [Frontend](#frontend)).

## Local development setup

### Backend

Requires Python 3.10+.

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # or: uv venv && source .venv/bin/activate
pip install -r requirements.txt                    # docling pulls in PyTorch, so this takes a while
cp .env.example .env                               # then set GROQ_API_KEY
uvicorn app.main:app --reload --host 0.0.0.0 --port 8888
```

`--host 0.0.0.0` is needed when the backend runs inside a Docker container (with port 8888 published) and the browser or frontend runs on the host. Without it, uvicorn listens only on the container's own loopback interface, so the host can't reach it. When everything runs on one machine, you can drop it.

Get a Groq API key at https://console.groq.com/keys.

Environment variables (`backend/.env`):

| Variable | Default | Description |
|---|---|---|
| `GROQ_API_KEY` | (none) | Required for quiz generation |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Any Groq chat model that supports JSON mode |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated list of allowed origins |
| `DATA_DIR` | `./data` | Where converted Markdown is stored |
| `CHUNK_CHARS` | `12000` | Chunk size used when splitting long documents |
| `MAX_UPLOAD_MB` | `50` | Upload size limit |
| `FRONTEND_DIST` | (unset) | If set to a built frontend folder, it is served at `/` (the Docker image sets this) |
| `LOG_LEVEL` | `INFO` | `DEBUG` also logs Markdown previews and each generated question |
| `LOG_FILE` | (unset) | Also write logs to this file, rotated at 10 MB with 5 backups (e.g. `./logs/app.log`) |
| `LOG_LLM_PAYLOADS` | `true` | Log the full LLM prompts and raw responses |
| `LOG_PAYLOAD_MAX_CHARS` | `0` | Truncate logged prompts and responses to this many characters (`0` = no limit) |

### Logging

The backend logs with Python's `logging` module to stdout, which `docker logs` also picks up, and optionally to `LOG_FILE`. Every line includes the id of the HTTP request that produced it, so you can follow one upload or quiz through every step. The id is also returned in the `X-Request-ID` response header, and you can set your own by sending that header.

```
INFO  [516ae54b] app.convert: upload received file='lecture.pdf' size=2.6 KB (2678 bytes) content_type=application/pdf parser=liteparse ocr=False
INFO  [516ae54b] app.convert: liteparse: pages=1 ocr=False in 0.09s
INFO  [516ae54b] app.storage: saved doc=cc5f… file='lecture.pdf' parser=liteparse chars=1446 path=data/documents/cc5f….md
INFO  [516ae54b] app.http: POST /api/convert -> 200 in 216 ms
INFO  [myquiz01] app.quiz: plan: 1446 chars -> 1 chunks (max 12000 chars); using 1 chunks, questions per chunk=[3] …
INFO  [myquiz01] app.llm: call start chunk=1/1 attempt=1 model=openai/gpt-oss-120b want=3 prompt_chars=2559 temperature=0.4
INFO  [myquiz01] app.llm: prompt chunk=1/1 attempt=1 --- system --- … --- user --- …
INFO  [myquiz01] app.llm: call done chunk=1/1 attempt=1 in 2.56s id=chatcmpl-… finish=stop tokens prompt=689 completion=916 total=1605
INFO  [myquiz01] app.llm: response chunk=1/1 attempt=1 {"questions": [...]}
INFO  [myquiz01] app.quiz: quiz done: 3/3 questions in 2.56s (failed chunks=0, duplicates dropped=0)
```

| Logger | What it records |
|---|---|
| `app.http` | Startup settings (the API key is shown only as set or missing), and the method, path, status and duration of each `/api` request |
| `app.convert` | Upload file name, size and type, the parser and OCR flag, page count, conversion time, Markdown size, rejected files and parser errors |
| `app.llm` | Each Groq call: model, attempt, latency, token usage, finish reason, plus the full prompt and raw response when `LOG_LLM_PAYLOADS=true` |
| `app.quiz` | How the document was split into chunks, invalid questions that were dropped (with the reason), retries, duplicates and the final count |
| `app.storage` | Documents saved and deleted |

Interactive API docs: http://localhost:8888/docs

### Frontend

Requires Node 20+.

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api to localhost:8888)
```

For a production build served from a different host, set `VITE_API_URL` (see `frontend/.env.example`), then run `npm run build`.

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Shows installed parsers, whether the Groq key is set, and the model |
| POST | `/api/convert` | multipart: `file` (PDF), `parser` (`docling`\|`liteparse`), `ocr` (bool, LiteParse only) |
| POST | `/api/documents/upload` | multipart: `file` (.md) |
| GET | `/api/documents` | List saved documents |
| GET | `/api/documents/{id}` | Document metadata and Markdown |
| GET | `/api/documents/{id}/markdown` | Download the `.md` file |
| DELETE | `/api/documents/{id}` | Delete a document |
| POST | `/api/quiz` | JSON: `{document_id, num_questions (1–50), difficulty: easy\|medium\|hard}` |
