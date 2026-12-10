import pytest

from tests.conftest import Harness, sign_in


async def test_email_code_sign_up_and_me(api: Harness) -> None:
    start = await api.client.post("/auth/email/start", json={"email": "Asha.Rao@Example.com"})
    assert start.status_code == 202
    body = start.json()
    code = body["dev_code"]
    assert len(code) == 6 and body["resend_after_seconds"] == 30

    email = api.last_email_to("asha.rao@example.com")
    assert code in email["text"]

    res = await api.client.post(
        "/auth/email/verify", json={"email": "asha.rao@example.com", "code": code}
    )
    assert res.status_code == 200
    session = res.json()
    assert session["token_type"] == "bearer"
    assert session["user"]["email"] == "asha.rao@example.com"
    assert session["user"]["status"] == "choose_role"

    me = await api.client.get("/me", headers={"Authorization": f"Bearer {session['access_token']}"})
    assert me.status_code == 200
    assert me.json()["role"] is None


async def test_code_can_only_be_used_once(api: Harness) -> None:
    code = (await api.client.post("/auth/email/start", json={"email": "a@example.com"})).json()[
        "dev_code"
    ]
    ok = await api.client.post("/auth/email/verify", json={"email": "a@example.com", "code": code})
    assert ok.status_code == 200
    again = await api.client.post(
        "/auth/email/verify", json={"email": "a@example.com", "code": code}
    )
    assert again.status_code == 401
    assert again.json()["error"]["code"] == "code_expired"


async def test_wrong_codes_count_down_then_lock(api: Harness) -> None:
    code = (await api.client.post("/auth/email/start", json={"email": "b@example.com"})).json()[
        "dev_code"
    ]
    wrong = "000000" if code != "000000" else "111111"
    for left in (4, 3, 2, 1):
        res = await api.client.post(
            "/auth/email/verify", json={"email": "b@example.com", "code": wrong}
        )
        assert res.status_code == 401
        assert res.json()["error"]["details"] == {"attempts_left": left}
    res = await api.client.post(
        "/auth/email/verify", json={"email": "b@example.com", "code": wrong}
    )
    assert res.json()["error"]["code"] == "code_attempts_exceeded"
    # Even the right code no longer works.
    res = await api.client.post("/auth/email/verify", json={"email": "b@example.com", "code": code})
    assert res.json()["error"]["code"] == "code_expired"


async def test_resend_has_a_cooldown(api: Harness) -> None:
    assert (
        await api.client.post("/auth/email/start", json={"email": "c@example.com"})
    ).status_code == 202
    res = await api.client.post("/auth/email/start", json={"email": "c@example.com"})
    assert res.status_code == 429
    assert res.json()["error"]["details"]["retry_after_seconds"] >= 1


async def test_invalid_email_and_code_format(api: Harness) -> None:
    assert (
        await api.client.post("/auth/email/start", json={"email": "not-an-email"})
    ).status_code == 422
    res = await api.client.post(
        "/auth/email/verify", json={"email": "c@example.com", "code": "12ab"}
    )
    assert res.status_code == 422


async def test_refresh_rotates_and_reuse_revokes_the_session(api: Harness) -> None:
    code = (await api.client.post("/auth/email/start", json={"email": "d@example.com"})).json()[
        "dev_code"
    ]
    first = (
        await api.client.post("/auth/email/verify", json={"email": "d@example.com", "code": code})
    ).json()

    second = await api.client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert second.status_code == 200
    new_refresh = second.json()["refresh_token"]
    assert new_refresh != first["refresh_token"]

    # Reusing the old token looks like theft: the whole session ends, new token included.
    reused = await api.client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert reused.json()["error"]["code"] == "session_revoked"
    after = await api.client.post("/auth/refresh", json={"refresh_token": new_refresh})
    assert after.status_code == 401


async def test_sign_out_ends_the_session(api: Harness) -> None:
    code = (await api.client.post("/auth/email/start", json={"email": "e@example.com"})).json()[
        "dev_code"
    ]
    s = (
        await api.client.post("/auth/email/verify", json={"email": "e@example.com", "code": code})
    ).json()
    assert (
        await api.client.post("/auth/sign-out", json={"refresh_token": s["refresh_token"]})
    ).status_code == 204
    res = await api.client.post("/auth/refresh", json={"refresh_token": s["refresh_token"]})
    assert res.status_code == 401


async def test_role_can_be_chosen_once(api: Harness) -> None:
    headers = await sign_in(api, "f@example.com")
    res = await api.client.post("/me/role", json={"role": "patient"}, headers=headers)
    assert res.status_code == 200
    assert res.json()["status"] == "patient_onboarding"
    again = await api.client.post("/me/role", json={"role": "doctor"}, headers=headers)
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "role_already_set"
    admin = await api.client.post("/me/role", json={"role": "admin"}, headers=headers)
    assert admin.status_code == 422


async def test_me_needs_a_valid_token(api: Harness) -> None:
    assert (await api.client.get("/me")).status_code == 401
    res = await api.client.get("/me", headers={"Authorization": "Bearer not-a-token"})
    assert res.status_code == 401


async def test_google_sign_in_creates_and_links_account(
    api: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    claims = {"sub": "google-123", "email": "Vikram@Example.com", "email_verified": True}
    monkeypatch.setattr("app.modules.identity.service._verify_google_token", lambda _t: claims)
    res = await api.client.post("/auth/google", json={"id_token": "x" * 40})
    assert res.status_code == 200
    user = res.json()["user"]
    assert user["email"] == "vikram@example.com"

    # The same person signing in with an emailed code reaches the same account.
    code = (
        await api.client.post("/auth/email/start", json={"email": "vikram@example.com"})
    ).json()["dev_code"]
    again = await api.client.post(
        "/auth/email/verify", json={"email": "vikram@example.com", "code": code}
    )
    assert again.json()["user"]["id"] == user["id"]


async def test_google_requires_a_verified_email(
    api: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    claims = {"sub": "google-456", "email": "x@example.com", "email_verified": False}
    monkeypatch.setattr("app.modules.identity.service._verify_google_token", lambda _t: claims)
    res = await api.client.post("/auth/google", json={"id_token": "x" * 40})
    assert res.status_code == 401
