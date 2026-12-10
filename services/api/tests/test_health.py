import asyncio

import pytest
from httpx import AsyncClient

from app.modules.health import service


async def _ok() -> None:
    return None


async def _fail() -> None:
    raise RuntimeError("connection refused")


async def _hang() -> None:
    await asyncio.sleep(10)


@pytest.fixture
def stub_checks(monkeypatch: pytest.MonkeyPatch):
    def apply(**checks):
        monkeypatch.setattr(service, "CHECKS", checks)

    return apply


async def test_health_ok_when_every_check_passes(client: AsyncClient, stub_checks) -> None:
    stub_checks(database=_ok, redis=_ok, storage=_ok, worker=_ok)
    res = await client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert set(body["checks"]) == {"database", "redis", "storage", "worker"}
    assert all(c["status"] == "ok" for c in body["checks"].values())


async def test_health_degraded_and_503_when_a_check_fails(client: AsyncClient, stub_checks) -> None:
    stub_checks(database=_ok, redis=_fail)
    res = await client.get("/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "degraded"
    assert body["checks"]["redis"] == {
        "status": "error",
        "latency_ms": body["checks"]["redis"]["latency_ms"],
        "detail": "connection refused",
    }


async def test_health_check_times_out(
    client: AsyncClient, stub_checks, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "health_check_timeout_seconds", 0.05)
    stub_checks(database=_hang)
    res = await client.get("/health")
    assert res.status_code == 503
    assert res.json()["checks"]["database"]["detail"] == "timed out after 0.05s"


async def test_liveness(client: AsyncClient) -> None:
    res = await client.get("/health/live")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


async def test_unknown_route_uses_standard_error_shape(client: AsyncClient) -> None:
    res = await client.get("/nope")
    assert res.status_code == 404
    assert res.json() == {"error": {"code": "not_found", "message": "Not Found", "details": None}}
