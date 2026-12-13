"""Demo sign-in (temporary, for live demos): one tap for a fixed list of existing accounts,
off unless switched on, and off again once its expiry passes."""

from datetime import UTC, datetime, timedelta

import pytest

from app.core.config import get_settings
from tests.conftest import Harness
from tests.helpers import approved_doctor, onboarded_patient

PATIENT = "demo.patient@example.com"
DOCTOR = "demo.doctor@example.com"


def _switch_on(monkeypatch: pytest.MonkeyPatch, emails: str, hours: float = 2) -> None:
    monkeypatch.setattr(get_settings(), "demo_sign_in_emails", emails)
    monkeypatch.setattr(
        get_settings(), "demo_sign_in_until", datetime.now(UTC) + timedelta(hours=hours)
    )


async def test_off_by_default(api: Harness) -> None:
    await onboarded_patient(api, PATIENT)
    assert (await api.client.get("/auth/demo-accounts")).json() == []
    res = await api.client.post("/auth/demo-sign-in", json={"email": PATIENT})
    assert res.status_code == 401 and res.json()["error"]["code"] == "demo_unavailable"


async def test_listed_accounts_sign_in_with_one_tap(
    api: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    await onboarded_patient(api, PATIENT)
    await approved_doctor(api, DOCTOR, name="Dr Demo")
    _switch_on(monkeypatch, f"{DOCTOR}, {PATIENT.upper()}, missing@example.com")

    accounts = (await api.client.get("/auth/demo-accounts")).json()
    # In the server's order, with names; accounts that don't exist are left out.
    assert accounts == [
        {"email": DOCTOR, "role": "doctor", "name": "Dr Demo"},
        {"email": PATIENT, "role": "patient", "name": "Asha Rao"},
    ]

    res = await api.client.post("/auth/demo-sign-in", json={"email": PATIENT})
    assert res.status_code == 200, res.text
    token = res.json()["access_token"]
    me = await api.client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["email"] == PATIENT and me.json()["role"] == "patient"

    # Never creates an account, even for a listed email.
    missing = await api.client.post("/auth/demo-sign-in", json={"email": "missing@example.com"})
    assert missing.status_code == 401


async def test_unlisted_accounts_still_need_a_code(
    api: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    await onboarded_patient(api, PATIENT)
    await approved_doctor(api, DOCTOR)
    _switch_on(monkeypatch, PATIENT)
    res = await api.client.post("/auth/demo-sign-in", json={"email": DOCTOR})
    assert res.status_code == 401


async def test_switches_itself_off_after_the_expiry(
    api: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    await onboarded_patient(api, PATIENT)
    _switch_on(monkeypatch, PATIENT, hours=-1)
    assert (await api.client.get("/auth/demo-accounts")).json() == []
    res = await api.client.post("/auth/demo-sign-in", json={"email": PATIENT})
    assert res.status_code == 401


def test_needs_an_expiry_with_a_timezone() -> None:
    s = get_settings().model_copy(
        update={"demo_sign_in_emails": PATIENT, "demo_sign_in_until": None}
    )
    assert s.demo_sign_in_list() == []
    naive = datetime.now() + timedelta(hours=1)  # deliberately no timezone
    assert s.model_copy(update={"demo_sign_in_until": naive}).demo_sign_in_list() == []
