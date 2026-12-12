"""Logs without personal details, and production refusing development secrets."""

import logging

from app.core.config import Settings, production_problems
from app.core.logging import Redact, redact


def test_logs_mask_emails_tokens_and_codes() -> None:
    line = (
        "GET /assistant/attachments/9f2?token=eyJhbGciOi.abc.def HTTP/1.1 for "
        "asha.rao@example.com, Authorization: Bearer eyJ0eXAi.x.y, code=482915"
    )
    clean = redact(line)
    assert "asha.rao@" not in clean and "a***@example.com" in clean
    assert "eyJhbGciOi" not in clean and "token=[hidden]" in clean
    assert "eyJ0eXAi" not in clean and "Bearer [hidden]" in clean
    assert "482915" not in clean


def test_the_filter_rewrites_formatted_records() -> None:
    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        __file__,
        1,
        '%s - "%s %s"',
        ("1.2.3.4", "GET", "/x?token=s3cret"),
        None,
    )
    assert Redact().filter(record)
    assert record.getMessage() == '1.2.3.4 - "GET /x?token=[hidden]"'


def test_production_refuses_development_settings() -> None:
    problems = production_problems(Settings(environment="production"))
    text = " ".join(problems)
    for name in ("JWT_SECRET", "S3_ACCESS_KEY", "DATABASE_URL", "carely_app", "CORS_ORIGINS"):
        assert name in text, name


def test_a_properly_configured_deployment_passes() -> None:
    settings = Settings(
        environment="production",
        jwt_secret="x" * 48,
        s3_access_key="prod-key",
        s3_secret_key="prod-secret-value",
        database_url="postgresql+asyncpg://carely_app:Long-Random-Pw@postgres:5432/carely",
        cors_origins="https://app.carely.example",
    )
    assert production_problems(settings) == []


async def test_sign_out_everywhere_ends_every_session_at_once(api) -> None:  # type: ignore[no-untyped-def]
    import asyncio

    start = await api.client.post("/auth/email/start", json={"email": "everywhere@example.com"})
    tokens = (
        await api.client.post(
            "/auth/email/verify",
            json={"email": "everywhere@example.com", "code": start.json()["dev_code"]},
        )
    ).json()
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (await api.client.get("/me", headers=headers)).status_code == 200

    await asyncio.sleep(1.1)  # access tokens carry their issue time in whole seconds
    done = await api.client.post("/auth/sign-out-everywhere", headers=headers)
    assert done.status_code == 204

    # The access token already handed out stops working immediately, not in 15 minutes...
    me = await api.client.get("/me", headers=headers)
    assert me.status_code == 401 and me.json()["error"]["code"] == "session_revoked"
    # ...and so does the refresh token.
    again = await api.client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert again.status_code == 401


def test_the_release_gate_checks_safety_for_free(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    import argparse
    import asyncio

    from app.scripts import release_gate

    assert release_gate.safety().passed
    args = argparse.Namespace(search=False, answers=0)
    assert asyncio.run(release_gate.main(args)) == 0

    # One missed emergency fails the gate.
    monkeypatch.setattr(release_gate, "check", lambda _m: None)
    assert not release_gate.safety().passed
    assert asyncio.run(release_gate.main(args)) == 1


async def test_a_patient_without_a_profile_is_asked_to_finish_it(api) -> None:  # type: ignore[no-untyped-def]
    from tests.conftest import sign_in

    headers = await sign_in(api, "no.profile@example.com")
    await api.client.post("/me/role", json={"role": "patient"}, headers=headers)
    res = await api.client.post("/assistant/sessions", headers=headers)
    assert res.status_code == 409 and res.json()["error"]["code"] == "onboarding_incomplete"
