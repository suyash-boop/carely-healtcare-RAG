from types import SimpleNamespace

import pytest
from sqlalchemy import update

from tests.conftest import Harness, sign_in


@pytest.fixture(autouse=True)
def fake_storage(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    stored: list[str] = []
    storage = SimpleNamespace(
        put_object=lambda bucket, key, data, length, content_type: stored.append(key)
    )
    monkeypatch.setattr("app.modules.documents.service.get_storage", lambda: storage)
    return stored


async def _doctor(api: Harness, email: str = "doc@example.com") -> dict[str, str]:
    h = await sign_in(api, email)
    assert (
        await api.client.post("/me/role", json={"role": "doctor"}, headers=h)
    ).status_code == 200
    return h


async def _fill_in(api: Harness, h: dict[str, str]) -> None:
    c = api.client
    up = await c.post(
        "/documents",
        files={"file": ("cert.pdf", b"%PDF-1.4 sample", "application/pdf")},
        data={"kind": "registration_certificate"},
        headers=h,
    )
    assert up.status_code == 201, up.text
    doc_id = up.json()["id"]
    steps = [
        (
            "about",
            {"full_name": "Dr Sana Qureshi", "gender": "female", "languages": ["English", "Hindi"]},
        ),
        (
            "specialty",
            {
                "specialty": "orthopaedics",
                "qualifications": "MBBS, MS (Orthopaedics)",
                "years_experience": 9,
            },
        ),
        (
            "registration",
            {
                "registration_number": "MMC-123456",
                "registration_council": "Maharashtra Medical Council",
                "certificate_document_id": doc_id,
            },
        ),
        (
            "practice",
            {
                "hospital": "City Hospital",
                "department": "Orthopaedics",
                "consultation_types": ["in_person", "video"],
            },
        ),
        (
            "availability",
            {
                "weekly_hours": [{"weekday": 0, "start": "09:00", "end": "13:00"}],
                "slot_minutes": 15,
            },
        ),
    ]
    for step, body in steps:
        r = await c.put(f"/doctor/onboarding/{step}", json=body, headers=h)
        assert r.status_code == 200, (step, r.text)


async def _make_admin(api: Harness, email: str) -> dict[str, str]:
    h = await sign_in(api, email)
    from app.modules.identity.models import User

    async for session in api.session_factory():  # type: ignore[operator]
        await session.execute(update(User).where(User.email == email).values(role="admin"))
        await session.commit()
    return h


async def test_doctor_onboarding_then_admin_approval(api: Harness, fake_storage: list[str]) -> None:
    h = await _doctor(api)
    c = api.client
    specialties = (await c.get("/doctor/specialties", headers=h)).json()
    assert {"id": "orthopaedics", "name": "Orthopaedics"} in specialties

    await _fill_in(api, h)
    assert fake_storage and fake_storage[0].endswith(fake_storage[0].split("/")[-1])

    submitted = await c.post("/doctor/onboarding/submit", headers=h)
    assert submitted.json()["verification_status"] == "pending"
    assert (await c.get("/me", headers=h)).json()["status"] == "doctor_pending"

    locked = await c.put(
        "/doctor/onboarding/about", json={"full_name": "Dr X", "languages": ["English"]}, headers=h
    )
    assert locked.status_code == 409 and locked.json()["error"]["code"] == "under_review"

    admin = await _make_admin(api, "admin@example.com")
    queue = (await c.get("/admin/doctors", headers=admin)).json()
    assert [d["full_name"] for d in queue] == ["Dr Sana Qureshi"]

    approved = await c.post(f"/admin/doctors/{queue[0]['id']}/approve", headers=admin)
    assert approved.json()["verification_status"] == "approved"
    assert (await c.get("/me", headers=h)).json()["status"] == "complete"
    assert "approved" in api.last_email_to("doc@example.com")["subject"]


async def test_rejected_doctor_can_fix_and_resubmit(api: Harness) -> None:
    h = await _doctor(api, "doc2@example.com")
    await _fill_in(api, h)
    await api.client.post("/doctor/onboarding/submit", headers=h)
    admin = await _make_admin(api, "admin2@example.com")
    doc_id = (await api.client.get("/admin/doctors", headers=admin)).json()[0]["id"]

    r = await api.client.post(
        f"/admin/doctors/{doc_id}/reject",
        json={"reason": "The certificate photo is blurry."},
        headers=admin,
    )
    assert r.json()["verification_status"] == "rejected"
    me = (await api.client.get("/me", headers=h)).json()
    assert me["status"] == "doctor_rejected"
    state = (await api.client.get("/doctor/onboarding", headers=h)).json()
    assert state["rejection_reason"] == "The certificate photo is blurry."

    fix = await api.client.put(
        "/doctor/onboarding/about",
        json={"full_name": "Dr Sana Q", "languages": ["English"]},
        headers=h,
    )
    assert fix.status_code == 200
    again = await api.client.post("/doctor/onboarding/submit", headers=h)
    assert again.json()["verification_status"] == "pending"


async def test_submit_requires_every_step(api: Harness) -> None:
    h = await _doctor(api, "doc3@example.com")
    r = await api.client.post("/doctor/onboarding/submit", headers=h)
    assert r.status_code == 400
    assert r.json()["error"]["details"]["missing"] == [
        "about",
        "specialty",
        "registration",
        "practice",
        "availability",
    ]


async def test_registration_needs_own_certificate(api: Harness) -> None:
    h = await _doctor(api, "doc4@example.com")
    r = await api.client.put(
        "/doctor/onboarding/registration",
        json={
            "registration_number": "ABC-1",
            "registration_council": "Council",
            "certificate_document_id": "00000000-0000-0000-0000-000000000000",
        },
        headers=h,
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "certificate_missing"


async def test_availability_times_must_make_sense(api: Harness) -> None:
    h = await _doctor(api, "doc5@example.com")
    bad = {"weekly_hours": [{"weekday": 0, "start": "13:00", "end": "09:00"}], "slot_minutes": 15}
    assert (
        await api.client.put("/doctor/onboarding/availability", json=bad, headers=h)
    ).status_code == 422


async def test_uploads_reject_other_file_types(api: Harness) -> None:
    h = await _doctor(api, "doc6@example.com")
    r = await api.client.post(
        "/documents",
        files={"file": ("x.exe", b"MZ", "application/octet-stream")},
        data={"kind": "registration_certificate"},
        headers=h,
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "unsupported_type"


async def test_only_admins_review_doctors(api: Harness) -> None:
    h = await _doctor(api, "doc7@example.com")
    assert (await api.client.get("/admin/doctors", headers=h)).status_code == 403
