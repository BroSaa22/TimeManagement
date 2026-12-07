from pathlib import Path
from typing import Literal
from pydantic import model_validator

from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./data/chronos.db"
    SECRET_KEY: str
    APP_ENV: Literal["development", "production"] = "development"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    EMAIL_PROVIDER: Literal["mailpit", "smtp", "mock"] = "mailpit"
    MAILPIT_HOST: str = "mailpit"
    MAILPIT_PORT: int = 1025
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "noreply@chronos.app"
    SMTP_STREAM: str = "outbound"

    POLZA_API_KEY: str = ""
    POLZA_BASE_URL: str = "https://polza.ai/api/v1"
    POLZA_MODEL_DEFAULT: str = "openai/gpt-4o-mini"
    POLZA_MODEL_GOAL_BREAKDOWN: str = "openai/gpt-4o-mini"
    POLZA_MODEL_GOAL_BREAKDOWN_PREMIUM: str = "anthropic/claude-3-5-sonnet"
    POLZA_MODEL_DAILY_REVIEW: str = "openai/gpt-4o-mini"
    POLZA_MODEL_PATTERNS: str = "openai/gpt-4o-mini"
    POLZA_MODEL_CHAT: str = "deepseek/deepseek-v4.1-flash-1017"
    POLZA_MAX_TOKENS: int = 2000
    POLZA_TIMEOUT_SEC: int = 60
    POLZA_DAILY_BUDGET_RUB: int = 100
    POLZA_CONTEXT_MAX_TOKENS: int = 8000
    POLZA_CONTEXT_MAX_TASKS: int = 50
    POLZA_CONTEXT_MAX_TIME_ENTRIES: int = 100
    POLZA_HTTP_PROXY: str = ""  # optional proxy for Polza API

    # LLM optimization (Phase 1)
    LLM_DAILY_CALL_LIMIT: int = 20
    LLM_CACHE_TTL_HOURS: int = 24
    LLM_MAX_TOKENS_GOAL_BREAKDOWN: int = 1200
    LLM_MAX_TOKENS_DAILY_REVIEW: int = 800
    LLM_MAX_TOKENS_CHAT: int = 800
    USD_TO_RUB: float = 95.0

    # Chat context compression
    LLM_CHAT_MAX_TASKS: int = 10
    LLM_CHAT_MAX_GOALS: int = 5
    LLM_CHAT_HISTORY_SIZE: int = 6

    @model_validator(mode="after")
    def validate_deployment(self):
        if self.APP_ENV == "production":
            if len(self.SECRET_KEY) < 32 or self.SECRET_KEY.startswith("change-"):
                raise ValueError("Set a random production SECRET_KEY of at least 32 characters")
            if self.EMAIL_PROVIDER != "smtp":
                raise ValueError("Production requires EMAIL_PROVIDER=smtp")
        if self.EMAIL_PROVIDER == "smtp" and not all(
            (self.SMTP_HOST, self.SMTP_USER, self.SMTP_PASSWORD, self.SMTP_FROM)
        ):
            raise ValueError("Configure SMTP_HOST, SMTP_USER, SMTP_PASSWORD and SMTP_FROM")
        return self

    @property
    def secure_cookies(self) -> bool:
        return self.APP_ENV == "production"

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_file_encoding="utf-8",
        hide_input_in_errors=True,
    )

settings = Settings()
