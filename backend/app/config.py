from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    data_dir: Path = Path("./data")
    max_upload_mb: int = 50
    # Markdown longer than this is split into chunks, and questions are spread across them.
    chunk_chars: int = 12_000
    # If set (e.g. in Docker), the built React app is served from this folder at "/".
    frontend_dist: Path | None = None

    # Logging (see app/logging_config.py)
    log_level: str = "INFO"
    log_file: Path | None = None
    log_llm_payloads: bool = True
    log_payload_max_chars: int = 0

    @property
    def documents_dir(self) -> Path:
        path = self.data_dir / "documents"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def quizzes_dir(self) -> Path:
        path = self.data_dir / "quizzes"
        path.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
