from datetime import UTC, datetime
from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All configuration comes from environment variables (see .env.example)."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    app_name: str = "Carely API"
    log_level: str = "INFO"

    # Comma-separated list of origins allowed to call the API from a browser (Expo web in dev).
    cors_origins: str = "http://localhost:8081,http://localhost:19006"

    database_url: str = Field(
        default="postgresql+asyncpg://hms:hms@localhost:5432/hms",
        description="SQLAlchemy async URL (asyncpg driver). In a deployment this is the "
        "restricted carely_app role, so row-level security applies.",
    )
    # The owner role, used only to run migrations. Empty: migrations use DATABASE_URL.
    migration_database_url: str = ""
    # Password for the restricted carely_app role. The migration that creates the role
    # sets it; empty leaves the role unable to sign in.
    app_db_password: str = ""
    redis_url: str = "redis://localhost:6379/0"

    s3_endpoint: str = "localhost:9000"
    s3_access_key: str = "hmsstorage"
    s3_secret_key: str = "hmsstorage-secret"
    s3_bucket: str = "hms-files"
    s3_secure: bool = False

    health_check_timeout_seconds: float = 2.0

    # Sign-in
    jwt_secret: str = Field(
        default="dev-only-secret-change-me-in-production-0000",
        description="Signs access tokens and hashes one-time codes. Set a long random value.",
    )
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    otp_ttl_seconds: int = 600
    otp_max_attempts: int = 5
    otp_resend_seconds: int = 30
    otp_max_sends_per_hour: int = 5
    # Per-user and per-address request limits (app.core.ratelimit).
    rate_limits_enabled: bool = True
    # TEMPORARY, for live demos: one-tap sign-in (no code) for these comma-separated
    # existing accounts, shown under the email box. Off unless both are set, and it
    # switches itself off at DEMO_SIGN_IN_UNTIL (an ISO time with a timezone).
    demo_sign_in_emails: str = ""
    demo_sign_in_until: datetime | None = None

    # Release gate thresholds (python -m app.scripts.release_gate).
    gate_max_false_alarms: int = 0
    gate_min_search_hit: float = 0.95
    gate_min_answered: float = 0.85
    gate_min_verified: float = 0.80
    gate_min_cited: float = 0.85
    # Comma-separated OAuth client IDs (iOS, Android, web) whose Google ID tokens we accept.
    google_client_ids: str = ""

    # Email (Resend). Without an API key, emails are written to the log instead of sent.
    # Addresses at reserved domains (example.com, *.test, ...) are never sent to.
    resend_api_key: str = ""
    email_from: str = "Carely <no-reply@example.com>"
    email_reply_to: str = ""
    # Development only: send every real email to this one address instead of the
    # recipient (the email says who it was for). Ignored in production.
    email_redirect_to: str = ""
    # Where buttons in emails point. No public web address yet: the Expo web dev server.
    app_url: str = "http://localhost:8081"

    max_upload_bytes: int = 10 * 1024 * 1024

    # Hospital
    hospital_name: str = "Carely Hospital"
    hospital_timezone: str = "Asia/Kolkata"
    booking_min_notice_minutes: int = 30
    booking_max_days_ahead: int = 60

    # Knowledge base and retrieval (Voyage AI). Without an API key, a local hashing embedder
    # stands in so development and tests work offline; its search quality is not meaningful.
    voyage_api_key: str = ""
    embedding_model: str = "voyage-4"
    embedding_dimensions: int = 1024
    rerank_model: str = "rerank-3"
    retrieval_candidates: int = 30  # per search method, before fusion
    rerank_candidates: int = 20  # fused results sent to the reranker
    # Hard stop well under Voyage's 200 million free tokens (each for embeddings and for
    # reranking), so the app never runs into paid usage. Counted from Voyage's own replies.
    voyage_token_limit: int = 150_000_000
    chunk_target_tokens: int = 450
    chunk_overlap_tokens: int = 60

    # Care assistant (Claude). The SDK reads ANTHROPIC_API_KEY from the environment.
    anthropic_api_key: str = ""
    # Needed when the API key belongs to the organisation rather than one workspace.
    anthropic_workspace_id: str = ""
    router_model: str = "claude-haiku-5-5"
    answer_model: str = "claude-sonnet-5-5"
    verifier_model: str = "claude-sonnet-5-5"
    answer_effort: str = "low"  # chat replies: fast; the verifier double-checks them
    verifier_effort: str = "medium"
    # Hard stop on spending: the assistant pauses for the day once Claude calls (estimated
    # from the token counts Claude returns) reach this many US dollars.
    claude_daily_budget_usd: float = 1.0
    # Doctor copilot: Sonnet for most work, Opus for summaries of long histories.
    copilot_model: str = "claude-sonnet-5-5"
    copilot_long_model: str = "claude-opus-5-5"
    copilot_effort: str = "medium"
    # A history whose records run longer than this (characters) counts as long.
    copilot_long_chars: int = 12_000
    copilot_daily_budget_usd: float = 2.0
    # A source must score at least this with the reranker to be given to the answer writer.
    min_source_score: float = 0.25

    # Voice and Indian languages (Sarvam AI). New accounts get Rs 100 of free credit; the
    # app stops calling Sarvam once its own estimate of use reaches sarvam_credit_limit_inr.
    sarvam_api_key: str = ""
    sarvam_stt_model: str = "saaras:v4"
    sarvam_tts_model: str = "bulbul:v3"
    sarvam_tts_speaker: str = "priya"
    sarvam_translate_model: str = "mayura:v1"
    sarvam_credit_limit_inr: float = 90.0
    voice_max_seconds: int = 30

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def google_client_id_list(self) -> list[str]:
        return [c.strip() for c in self.google_client_ids.split(",") if c.strip()]

    def demo_sign_in_list(self, now: datetime | None = None) -> list[str]:
        """The accounts allowed one-tap demo sign-in right now: empty unless an expiry is
        set and still in the future."""
        until = self.demo_sign_in_until
        if until is None or until.tzinfo is None:
            return []
        if (now or datetime.now(UTC)) >= until:
            return []
        return [e.strip().lower() for e in self.demo_sign_in_emails.split(",") if e.strip()]

    @property
    def expose_dev_codes(self) -> bool:
        """In development only, sign-in codes are also returned by the API so you can test
        on a phone without an email provider."""
        return self.environment == "development"

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


def production_problems(settings: Settings) -> list[str]:
    """Settings that are unsafe in production: development defaults, weak or missing
    secrets, and services pointing at a developer's machine."""
    problems = []
    if settings.jwt_secret.startswith("dev-only") or len(settings.jwt_secret) < 32:
        problems.append("JWT_SECRET must be a random value of at least 32 characters.")
    if settings.s3_access_key == "hmsstorage" or settings.s3_secret_key == "hmsstorage-secret":
        problems.append("S3_ACCESS_KEY and S3_SECRET_KEY must not be the development values.")
    db = settings.database_url
    if ":hms@" in db or ":carely_app@" in db or "localhost" in db:
        problems.append("DATABASE_URL must use the deployment's own password and host.")
    if not db.split("//", 1)[-1].startswith("carely_app:"):
        problems.append("DATABASE_URL must connect as the carely_app role (row-level security).")
    if any("localhost" in o or "127.0.0.1" in o for o in settings.cors_origin_list):
        problems.append("CORS_ORIGINS must list the real app address, not localhost.")
    if settings.email_redirect_to:
        problems.append("EMAIL_REDIRECT_TO is for development only; leave it empty.")
    return problems


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.is_production:
        problems = production_problems(settings)
        if problems:
            raise RuntimeError("Not safe to run in production:\n- " + "\n- ".join(problems))
    return settings
