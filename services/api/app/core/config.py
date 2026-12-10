from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All configuration comes from environment variables (see .env.example)."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    app_name: str = "Healthcare Assistant API"
    log_level: str = "INFO"

    # Comma-separated list of origins allowed to call the API from a browser (Expo web in dev).
    cors_origins: str = "http://localhost:8081,http://localhost:19006"

    database_url: str = Field(
        default="postgresql+asyncpg://hms:hms@localhost:5432/hms",
        description="SQLAlchemy async URL (asyncpg driver).",
    )
    redis_url: str = "redis://localhost:6379/0"

    s3_endpoint: str = "localhost:9000"
    s3_access_key: str = "hmsstorage"
    s3_secret_key: str = "hmsstorage-secret"
    s3_bucket: str = "hms-files"
    s3_secure: bool = False

    health_check_timeout_seconds: float = 2.0

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
