# PDF → Quiz Generator

Turn a lecture PDF or a research paper into Markdown, then generate multiple-choice quiz questions from it.

- **Backend:** FastAPI. Converts PDFs with **Docling** or **LiteParse**, and generates questions with the **Groq** API.
- **Frontend:** React, Vite and Tailwind CSS.

## Screenshots

**1. Upload a PDF and pick a parser**

![Upload a PDF and choose LiteParse or Docling](docs/screenshots/document-loading.png)

**2. Preview the Markdown and set up the quiz**

![Converted Markdown preview with quiz settings](docs/screenshots/document-parsing.png)

**3. Take the quiz**

![Generated multiple-choice questions](docs/screenshots/quiz-generation.png)

**4. Presentation mode**

![Presentation mode showing the answer, explanation and source quote](docs/screenshots/quiz-preview.png)

## How it works

1. **Convert.** Upload a PDF and choose a parser. The Markdown is saved to `backend/data/documents/`. You can also upload a `.md` file and skip this step.
2. **Generate.** The Markdown is split at headings into chunks of about 12k characters. Groq generates questions for the chunks in parallel. Each question has 4 options, an explanation and a quote from the document. Options are shuffled so the answer isn't always in the same spot.
3. **Quiz.** Answer the questions, check your score, retry, export as JSON, or use presentation mode. The last quiz for each document is saved.

| Parser | Best for |
|---|---|
| LiteParse | Fast and lightweight. Good for clean, text-based PDFs. Optional OCR. |
| Docling | ML layout and table models. Slower, but better on complex papers and tables. |

## Quick start

You need a Groq API key from https://console.groq.com/keys.

```bash
cp backend/.env.example backend/.env   # then set GROQ_API_KEY
```

### Docker

```bash
docker build -t pdf-quiz .
docker run --rm -p 8888:8888 --env-file backend/.env -v pdf-quiz-data:/app/data pdf-quiz
```

Open http://localhost:8888. The first build takes a few minutes, because it downloads CPU-only PyTorch and Docling's models.

### Without Docker

Set up the backend once (Python 3.10+):

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

Then, from the project root, build the frontend and serve everything on one port:

```bash
./run.sh              # http://localhost:8888
PORT=9000 ./run.sh    # use a different port
```

### Development

Run the backend and frontend separately, with live reload:

```bash
# terminal 1
cd backend && source .venv/bin/activate
uvicorn app.main:app --reload --port 8888

# terminal 2 (Node 20+)
cd frontend && npm install && npm run dev   # http://localhost:5173
```

API docs: http://localhost:8888/docs

## Configuration

Set these in `backend/.env`:

| Variable | Default | Description |
|---|---|---|
| `GROQ_API_KEY` | (none) | Required |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Any Groq chat model with JSON mode |
| `DATA_DIR` | `./data` | Where documents and quizzes are stored |
| `CHUNK_CHARS` | `12000` | Chunk size for long documents |
| `MAX_UPLOAD_MB` | `50` | Upload size limit |
| `CORS_ORIGINS` | `http://localhost:5173` | Allowed frontend origins |
| `LOG_LEVEL` | `INFO` | `DEBUG` adds Markdown previews and each question |
| `LOG_FILE` | (unset) | Also write logs to a rotating file |
| `LOG_LLM_PAYLOADS` | `true` | Log full LLM prompts and responses |

Every log line includes a request ID, also returned in the `X-Request-ID` header, so you can follow one upload or quiz from start to finish.

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Installed parsers, Groq key status and model |
| POST | `/api/convert` | Convert a PDF (`file`, `parser`, `ocr`) |
| POST | `/api/documents/upload` | Upload a `.md` file |
| GET | `/api/documents` | List documents |
| GET | `/api/documents/{id}` | Get a document with its Markdown |
| GET | `/api/documents/{id}/markdown` | Download the `.md` |
| DELETE | `/api/documents/{id}` | Delete a document |
| POST | `/api/quiz` | Generate a quiz (`document_id`, `num_questions` 1–50, `difficulty`) |
| GET | `/api/documents/{id}/quiz` | Get the last quiz for a document |
