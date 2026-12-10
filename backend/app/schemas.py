from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

ParserName = Literal["docling", "liteparse"]
Difficulty = Literal["easy", "medium", "hard"]


class DocumentMeta(BaseModel):
    id: str
    filename: str
    parser: ParserName | Literal["upload"]
    created_at: datetime
    chars: int
    duration_s: float | None = None


class DocumentOut(DocumentMeta):
    markdown: str


class QuizRequest(BaseModel):
    document_id: str
    num_questions: int = Field(default=10, ge=1, le=50)
    difficulty: Difficulty = "medium"


class Question(BaseModel):
    question: str
    options: list[str] = Field(min_length=4, max_length=4)
    answer_index: int = Field(ge=0, le=3)
    explanation: str = ""
    source_quote: str = ""

    @field_validator("options")
    @classmethod
    def options_distinct(cls, v: list[str]) -> list[str]:
        v = [o.strip() for o in v]
        if len({o.lower() for o in v}) != 4:
            raise ValueError("options must be 4 distinct strings")
        return v


class QuizOut(BaseModel):
    document_id: str
    model: str
    questions: list[Question]
    difficulty: Difficulty | None = None
    created_at: datetime | None = None
