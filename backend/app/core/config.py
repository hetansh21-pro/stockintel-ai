import secrets
from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "AI Stock Intelligence"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # Database & Cache
    DATABASE_URL: str = "sqlite:///./ai_stock_intelligence.db"
    REDIS_URL: str = ""
    CACHE_TTL_SECONDS: int = 300

    # Security
    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours
    RATE_LIMIT_RPM: int = 180
    CORS_ORIGINS: List[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    # Data Providers
    ENABLE_LIVE_YAHOO_FINANCE: bool = True
    LIVE_FETCH_TIMEOUT_SECONDS: float = 6.0
    DEFAULT_MARKET: str = "IN"

    # Optional LLM Configuration (strictly server-side; never exposed to frontend)
    LLM_PROVIDER: str = "deterministic"  # "deterministic" | "openai" | "gemini"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"

    # Storage
    UPLOAD_DIR: str = "./uploads"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def resolved_jwt_secret(self) -> str:
        if self.JWT_SECRET_KEY and len(self.JWT_SECRET_KEY) >= 16:
            return self.JWT_SECRET_KEY
        # Generate stable per-process ephemeral secret for dev when env var not set
        return _EPHEMERAL_DEV_SECRET


_EPHEMERAL_DEV_SECRET = secrets.token_urlsafe(48)


@lru_cache()
def get_settings() -> Settings:
    return Settings()
