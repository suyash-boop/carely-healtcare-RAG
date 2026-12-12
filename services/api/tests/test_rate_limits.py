"""Rate limits: per address for sign-in, per user once signed in, with a backstop for all."""

import pytest

from app.core import ratelimit
from tests.conftest import Harness, sign_in


async def test_sign_in_codes_are_limited_per_address(api: Harness) -> None:
    for n in range(20):
        res = await api.client.post("/auth/email/start", json={"email": f"rl{n}@example.com"})
        assert res.status_code == 202, (n, res.text)
    res = await api.client.post("/auth/email/start", json={"email": "rl-last@example.com"})
    assert res.status_code == 429
    assert res.json()["error"]["code"] == "too_many_requests"
    assert 0 < int(res.headers["retry-after"]) <= 3600


async def test_signed_in_limits_count_each_person_separately(
    api: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ratelimit, "RULES", [ratelimit._rule("me", "GET", r"^/me$", 2, 600)])
    asha = await sign_in(api, "rl.asha@example.com")
    ravi = await sign_in(api, "rl.ravi@example.com")
    for _ in range(2):
        assert (await api.client.get("/me", headers=asha)).status_code == 200
    assert (await api.client.get("/me", headers=asha)).status_code == 429
    # Someone else on the same address still has their own allowance.
    assert (await api.client.get("/me", headers=ravi)).status_code == 200


async def test_every_request_has_a_per_address_backstop(
    api: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ratelimit, "BACKSTOP", ratelimit._rule("any", "*", r"", 3, 60, "ip"))
    codes = [(await api.client.get("/health/live")).status_code for _ in range(4)]
    assert codes[:3] != [429] * 3 and codes[3] == 429


async def test_requests_still_work_if_the_counter_is_down(
    api: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken() -> None:
        raise ConnectionError("redis is down")

    monkeypatch.setattr(ratelimit, "get_redis", broken)
    monkeypatch.setattr(ratelimit, "BACKSTOP", ratelimit._rule("any", "*", r"", 1, 60, "ip"))
    for _ in range(3):
        assert (await api.client.get("/health/live")).status_code != 429
