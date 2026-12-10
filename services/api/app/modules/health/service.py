"""Checks that the API can reach everything it depends on."""

import asyncio
import time
from collections.abc import Awaitable, Callable

from sqlalchemy import text

from app import __version__
from app.core.config import get_settings
from app.core.db import get_engine
from app.core.redis import get_redis
from app.core.storage import get_storage
from app.modules.health.schemas import ComponentStatus, HealthResponse
from app.modules.system.service import WORKER_HEARTBEAT_KEY, WORKER_HEARTBEAT_MAX_AGE_SECONDS


async def check_database() -> None:
    async with get_engine().connect() as conn:
        await conn.execute(text("SELECT 1"))


async def check_redis() -> None:
    await get_redis().ping()


async def check_storage() -> None:
    bucket = get_settings().s3_bucket
    exists = await asyncio.to_thread(get_storage().bucket_exists, bucket)
    if not exists:
        raise RuntimeError(f"bucket '{bucket}' is missing")


async def check_worker() -> None:
    last = await get_redis().get(WORKER_HEARTBEAT_KEY)
    if last is None:
        raise RuntimeError("no heartbeat from the worker yet")
    age = time.time() - float(last)
    if age > WORKER_HEARTBEAT_MAX_AGE_SECONDS:
        raise RuntimeError(f"last worker heartbeat was {int(age)}s ago")


CHECKS: dict[str, Callable[[], Awaitable[None]]] = {
    "database": check_database,
    "redis": check_redis,
    "storage": check_storage,
    "worker": check_worker,
}


async def _run(check: Callable[[], Awaitable[None]], limit_seconds: float) -> ComponentStatus:
    started = time.perf_counter()
    try:
        async with asyncio.timeout(limit_seconds):
            await check()
        status, detail = "ok", None
    except TimeoutError:
        status, detail = "error", f"timed out after {limit_seconds:g}s"
    except Exception as exc:
        status, detail = "error", str(exc) or type(exc).__name__
    latency_ms = round((time.perf_counter() - started) * 1000, 1)
    return ComponentStatus(status=status, latency_ms=latency_ms, detail=detail)


async def get_health() -> HealthResponse:
    settings = get_settings()
    names = list(CHECKS)
    results = await asyncio.gather(
        *(_run(CHECKS[n], settings.health_check_timeout_seconds) for n in names)
    )
    checks = dict(zip(names, results, strict=True))
    if settings.is_production:
        # Don't reveal internal error text publicly.
        for c in checks.values():
            if c.detail:
                c.detail = "unavailable"
    overall = "ok" if all(c.status == "ok" for c in checks.values()) else "degraded"
    return HealthResponse(
        status=overall, version=__version__, environment=settings.environment, checks=checks
    )
