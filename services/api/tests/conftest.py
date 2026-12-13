"""Test setup.

- Unit tests use `client` with no database.
- Integration tests use `api`: a real Postgres test database (hms_test, created on the local
  Docker Postgres), each test wrapped in a transaction that is rolled back afterwards.
  The tables are made by the owner role; the app then connects as the restricted
  carely_app role, so every test runs under the row-level security policies.
  Redis is faked, emails are captured, Google and file storage are stubbed per test.
  If Postgres isn't running, integration tests are skipped.
"""

import asyncio
import os
from collections.abc import AsyncIterator
from dataclasses import dataclass, field

import fakeredis
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

import app.models  # noqa: F401
from app.core import redis as redis_module
from app.core import rls
from app.core.db import Base, get_session
from app.main import create_app

ADMIN_URL = os.environ.get(
    "TEST_ADMIN_DATABASE_URL", "postgresql+asyncpg://hms:hms@localhost:5432/hms"
)
TEST_DB = "hms_test"
TEST_URL = ADMIN_URL.rsplit("/", 1)[0] + f"/{TEST_DB}"
APP_PASSWORD = os.environ.get("TEST_APP_DB_PASSWORD", "carely_app")
# The same database, as the restricted role the app uses in a deployment.
APP_URL = TEST_URL.replace(
    TEST_URL.split("//", 1)[1].split("@", 1)[0], f"{rls.APP_ROLE}:{APP_PASSWORD}", 1
)


@pytest.fixture(autouse=True)
def offline_embeddings(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests never call Voyage AI or Sarvam: the local stand-in embedder is used, reranking
    is off and voice is unavailable unless a test fakes it, even when .env has keys."""
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "voyage_api_key", "")
    monkeypatch.setattr(get_settings(), "sarvam_api_key", "")


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    # No lifespan: unit tests don't need real Postgres, Redis or storage.
    app = create_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def _prepare_database() -> None:
    admin = create_async_engine(ADMIN_URL, isolation_level="AUTOCOMMIT", poolclass=NullPool)
    async with admin.connect() as conn:
        exists = await conn.scalar(
            text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": TEST_DB}
        )
        if not exists:
            await conn.execute(text(f'CREATE DATABASE "{TEST_DB}"'))
    await admin.dispose()

    engine = create_async_engine(TEST_URL, poolclass=NullPool)
    async with engine.begin() as conn:
        for ext in ("vector", "pgcrypto", "citext", "btree_gist"):
            await conn.execute(text(f"CREATE EXTENSION IF NOT EXISTS {ext}"))
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
        await conn.execute(
            text(
                f"""DO $$ BEGIN
                      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{rls.APP_ROLE}') THEN
                        CREATE ROLE {rls.APP_ROLE} LOGIN PASSWORD '{APP_PASSWORD}';
                      END IF;
                    END $$"""
            )
        )
        await conn.execute(
            text(
                f"ALTER ROLE {rls.APP_ROLE} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '{APP_PASSWORD}'"
            )
        )
        for statement in rls.statements():
            await conn.execute(text(statement))
    await engine.dispose()


@pytest.fixture(scope="session")
def database_ready() -> bool:
    try:
        asyncio.run(_prepare_database())
    except OSError as exc:
        pytest.skip(f"Postgres isn't reachable for integration tests: {exc}")
    return True


@dataclass
class Harness:
    client: AsyncClient
    session_factory: object
    emails: list[dict] = field(default_factory=list)

    def last_email_to(self, to: str) -> dict:
        return next(e for e in reversed(self.emails) if e["to"] == to)


@pytest.fixture
async def api(database_ready: bool, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[Harness]:
    engine = create_async_engine(APP_URL, poolclass=NullPool)
    conn = await engine.connect()
    outer = await conn.begin()

    async def session_override() -> AsyncIterator[AsyncSession]:
        """Sessions for test code (fixtures that seed or inspect rows)."""
        async with AsyncSession(
            bind=conn, expire_on_commit=False, join_transaction_mode="create_savepoint"
        ) as s:
            yield s

    async def request_session() -> AsyncIterator[AsyncSession]:
        """Sessions for requests: like get_session, each starts signed out. All requests
        share one connection and outer transaction here, so without this the previous
        request's user would leak in and hide routes that never set who's asking."""
        async with AsyncSession(
            bind=conn, expire_on_commit=False, join_transaction_mode="create_savepoint"
        ) as s:
            rls.mark_anonymous(s)
            yield s

    monkeypatch.setattr(redis_module, "_client", fakeredis.FakeAsyncRedis(decode_responses=True))

    emails: list[dict] = []

    def capture(to: str, subject: str, html: str, text: str, kind: str = "general") -> None:
        emails.append({"to": to, "subject": subject, "text": text, "kind": kind})

    monkeypatch.setattr("app.modules.notifications.service._enqueue", capture)

    app = create_app()
    app.dependency_overrides[get_session] = request_session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield Harness(client=c, session_factory=session_override, emails=emails)

    await outer.rollback()
    await conn.close()
    await engine.dispose()


async def sign_in(h: Harness, email: str) -> dict[str, str]:
    """Signs in with an emailed code and returns auth headers."""
    start = await h.client.post("/auth/email/start", json={"email": email})
    assert start.status_code == 202, start.text
    code = start.json()["dev_code"]
    res = await h.client.post("/auth/email/verify", json={"email": email, "code": code})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}
