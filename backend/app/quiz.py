"""Multiple-choice quiz generation with Groq.

Long documents are split into heading-aligned chunks; the requested questions are
spread across chunks and generated concurrently, so every question is grounded in
text the model actually saw.
"""

import asyncio
import json
import logging
import random
import re
import time

from groq import AsyncGroq
from pydantic import ValidationError

from .config import get_settings
from .logging_config import truncate
from .schemas import Difficulty, Question

SYSTEM_PROMPT = """You write multiple-choice quiz questions from study material (lecture notes or research papers).

Rules:
- Every question MUST be answerable using ONLY the provided document text. Never rely on outside knowledge.
- Each question has exactly 4 options; exactly one is correct.
- Distractors must be plausible and of similar length/style to the correct answer, but clearly wrong according to the text.
- Do not use "All of the above" or "None of the above".
- Prefer questions about key concepts, definitions, methods, results and conclusions over trivia (page numbers, author emails, reference lists).
- "source_quote" is a short verbatim excerpt (max ~30 words) from the document that supports the correct answer.
- "explanation" briefly says why the correct answer is right.
- Do not repeat questions.

Respond with JSON only, in this shape:
{"questions": [{"question": "...", "options": ["...", "...", "...", "..."], "answer_index": 0, "explanation": "...", "source_quote": "..."}]}"""

DIFFICULTY_HINTS = {
    "easy": "Easy: test recall of explicitly stated facts and definitions.",
    "medium": "Medium: mix recall with understanding of how concepts relate.",
    "hard": "Hard: test deeper understanding, comparisons, implications and reasoning about methods or results stated in the text.",
}


log = logging.getLogger("app.quiz")
llm_log = logging.getLogger("app.llm")


class QuizGenerationError(RuntimeError):
    pass


def split_markdown(markdown: str, max_chars: int) -> list[str]:
    """Split on headings, then pack sections into chunks of at most ~max_chars."""
    sections = re.split(r"(?m)^(?=#{1,6}\s)", markdown)
    pieces: list[str] = []
    for section in sections:
        if not section.strip():
            continue
        while len(section) > max_chars:  # oversized section: split on paragraph boundary
            cut = section.rfind("\n\n", 0, max_chars)
            cut = cut if cut > max_chars // 2 else max_chars
            pieces.append(section[:cut])
            section = section[cut:]
        pieces.append(section)

    chunks: list[str] = []
    current = ""
    for piece in pieces:
        if current and len(current) + len(piece) > max_chars:
            chunks.append(current)
            current = ""
        current += piece
    if current.strip():
        chunks.append(current)
    return chunks


def allocate(num_questions: int, chunks: list[str]) -> list[tuple[str, int]]:
    """Distribute questions across chunks proportionally to their length."""
    # Ignore tiny chunks (e.g. a lone title) when there is anything better.
    usable = [c for c in chunks if len(c.strip()) > 300] or chunks
    if num_questions < len(usable):
        step = len(usable) / num_questions
        usable = [usable[int(i * step)] for i in range(num_questions)]
    total = sum(len(c) for c in usable)
    counts = [max(1, round(num_questions * len(c) / total)) for c in usable]
    # Fix rounding so counts sum to num_questions.
    while sum(counts) > num_questions:
        counts[counts.index(max(counts))] -= 1
    while sum(counts) < num_questions:
        counts[counts.index(min(counts))] += 1
    return [(c, n) for c, n in zip(usable, counts) if n > 0]


def _parse_questions(raw: str, tag: str) -> list[Question]:
    data = json.loads(raw)
    items = data.get("questions", []) if isinstance(data, dict) else data
    questions = []
    for i, item in enumerate(items):
        try:
            questions.append(Question.model_validate(item))
        except ValidationError as e:
            # Drop malformed questions instead of failing the whole quiz.
            errors = "; ".join(f"{'.'.join(map(str, err['loc']))}: {err['msg']}" for err in e.errors())
            log.warning("%s dropped invalid question #%d: %s | item=%s", tag, i + 1, errors, json.dumps(item, ensure_ascii=False)[:500])
    return questions


def _shuffle_options(q: Question) -> Question:
    """LLMs favour putting the answer first; shuffle so position carries no signal."""
    correct = q.options[q.answer_index]
    options = q.options[:]
    random.shuffle(options)
    return q.model_copy(update={"options": options, "answer_index": options.index(correct)})


async def _generate_for_chunk(
    client: AsyncGroq, model: str, chunk: str, n: int, difficulty: Difficulty, chunk_no: int, chunk_total: int
) -> list[Question]:
    settings = get_settings()
    user = (
        f"Write exactly {n} multiple-choice question{'s' if n != 1 else ''}. {DIFFICULTY_HINTS[difficulty]}\n\n"
        f"<document>\n{chunk}\n</document>"
    )
    messages = [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}]
    questions: list[Question] = []
    max_attempts = 2
    for attempt in range(1, max_attempts + 1):
        tag = f"chunk={chunk_no}/{chunk_total} attempt={attempt}"
        llm_log.info("call start %s model=%s want=%d prompt_chars=%d temperature=0.4", tag, model, n, len(SYSTEM_PROMPT) + len(user))
        if settings.log_llm_payloads:
            llm_log.info("prompt %s\n--- system ---\n%s\n--- user ---\n%s", tag, SYSTEM_PROMPT, truncate(user, settings.log_payload_max_chars))
        start = time.perf_counter()
        try:
            resp = await client.chat.completions.create(
                model=model,
                messages=messages,
                response_format={"type": "json_object"},
                temperature=0.4,
            )
        except Exception:
            llm_log.exception("call failed %s after %.2fs", tag, time.perf_counter() - start)
            raise
        elapsed = time.perf_counter() - start
        content = resp.choices[0].message.content or "{}"
        usage = resp.usage
        llm_log.info(
            "call done %s in %.2fs id=%s finish=%s tokens prompt=%s completion=%s total=%s response_chars=%d",
            tag, elapsed, resp.id, resp.choices[0].finish_reason,
            getattr(usage, "prompt_tokens", None), getattr(usage, "completion_tokens", None), getattr(usage, "total_tokens", None),
            len(content),
        )
        if settings.log_llm_payloads:
            llm_log.info("response %s\n%s", tag, truncate(content, settings.log_payload_max_chars))
        try:
            questions = _parse_questions(content, tag)
        except json.JSONDecodeError as e:
            log.warning("%s response is not valid JSON: %s", tag, e)
            questions = []
        if len(questions) >= n:
            break
        log.warning("%s got %d valid questions, wanted %d%s", tag, len(questions), n, ", retrying" if attempt < max_attempts else "")
    return questions[:n]


async def generate_quiz(markdown: str, num_questions: int, difficulty: Difficulty) -> tuple[str, list[Question]]:
    settings = get_settings()
    if not settings.groq_api_key:
        log.error("GROQ_API_KEY is not set")
        raise QuizGenerationError("GROQ_API_KEY is not set. Add it to backend/.env.")
    if len(markdown.strip()) < 200:
        raise QuizGenerationError("The document has too little text to generate a quiz from.")

    client = AsyncGroq(api_key=settings.groq_api_key)
    chunks = split_markdown(markdown, settings.chunk_chars)
    plan = allocate(num_questions, chunks)
    log.info(
        "plan: %d chars -> %d chunks (max %d chars); using %d chunks, questions per chunk=%s, chunk sizes=%s",
        len(markdown), len(chunks), settings.chunk_chars, len(plan), [n for _, n in plan], [len(c) for c, _ in plan],
    )
    start = time.perf_counter()
    results = await asyncio.gather(
        *(
            _generate_for_chunk(client, settings.groq_model, chunk, n, difficulty, i + 1, len(plan))
            for i, (chunk, n) in enumerate(plan)
        ),
        return_exceptions=True,
    )

    questions: list[Question] = []
    seen: set[str] = set()
    errors = []
    duplicates = 0
    for i, result in enumerate(results):
        if isinstance(result, BaseException):
            log.error("chunk=%d/%d failed: %s: %s", i + 1, len(plan), type(result).__name__, result)
            errors.append(result)
            continue
        for q in result:
            key = q.question.strip().lower()
            if key not in seen:
                seen.add(key)
                questions.append(_shuffle_options(q))
            else:
                duplicates += 1

    log.info(
        "quiz done: %d/%d questions in %.2fs (failed chunks=%d, duplicates dropped=%d)",
        len(questions), num_questions, time.perf_counter() - start, len(errors), duplicates,
    )
    for i, q in enumerate(questions, 1):
        log.debug(
            "Q%d: %s | options=%s | answer=%s | quote=%r",
            i, q.question, q.options, "ABCD"[q.answer_index], q.source_quote,
        )

    if not questions:
        detail = f": {errors[0]}" if errors else ""
        raise QuizGenerationError(f"The model did not return any valid questions{detail}")
    if len(questions) < num_questions:
        log.warning("returning fewer questions than requested: %d < %d", len(questions), num_questions)
    return settings.groq_model, questions
