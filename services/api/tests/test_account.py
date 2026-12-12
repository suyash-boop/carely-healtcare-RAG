"""Settings: email preferences (and that every email respects them), a patient's data
download, closing an account, and doctors editing their hours after verification."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.modules.identity.models import User
from app.modules.patients.models import Patient
from app.modules.scheduling.models import Appointment
from app.modules.scheduling.reminders import send_due_reminders
from tests.conftest import Harness, sign_in
from tests.helpers import ALL_WEEK_9_TO_5, approved_doctor, db, onboarded_patient


async def _patient_id(h: Harness, email: str) -> str:
    async with db(h) as s:
        uid = await s.scalar(select(User.id).where(User.email == email))
        return str(await s.scalar(select(Patient.id).where(Patient.user_id == uid)))


async def _book(h: Harness, pid: str, did: str, when: datetime) -> None:
    async with db(h) as s:
        s.add(
            Appointment(
                patient_id=pid,
                practitioner_id=did,
                starts_at=when,
                ends_at=when + timedelta(minutes=30),
                status="booked",
                consultation_type="in_person",
            )
        )
        await s.commit()


async def test_preferences_default_on_and_save(api: Harness) -> None:
    c = api.client
    p = await onboarded_patient(api, "prefs.patient@example.com")
    assert (await c.get("/me/preferences", headers=p)).json() == {
        "email_reminders": True,
        "email_messages": True,
        "email_alerts": True,
    }
    saved = await c.patch("/me/preferences", json={"email_reminders": False}, headers=p)
    assert saved.json()["email_reminders"] is False and saved.json()["email_messages"] is True
    assert (await c.get("/me/preferences", headers=p)).json()["email_reminders"] is False


async def test_reminder_and_message_emails_follow_preferences(api: Harness) -> None:
    c = api.client
    p = await onboarded_patient(api, "mail.patient@example.com")
    pid = await _patient_id(api, "mail.patient@example.com")
    did = await approved_doctor(api, "mail.doctor@example.com")
    doctor = await sign_in(api, "mail.doctor@example.com")
    await _book(api, pid, did, datetime.now(UTC) + timedelta(hours=3))

    await c.patch("/me/preferences", json={"email_reminders": False}, headers=p)
    async with db(api) as s:
        assert await send_due_reminders(s) == 1  # marked as handled...
    assert not [
        e
        for e in api.emails
        if e["to"] == "mail.patient@example.com" and "Reminder" in e["subject"]
    ]

    # One email per unread conversation, with no health details in it.
    t = (await c.post("/messages/threads", json={"practitioner_id": did}, headers=p)).json()
    for body in ("My sugar is 210 today", "And I feel dizzy"):
        await c.post(f"/messages/threads/{t['id']}/messages", json={"body": body}, headers=p)

    def to_doctor_messages() -> list[dict]:
        return [
            e
            for e in api.emails
            if e["to"] == "mail.doctor@example.com" and e["subject"].startswith("New message")
        ]

    to_doctor = to_doctor_messages()
    assert len(to_doctor) == 1
    assert "sugar" not in to_doctor[0]["text"] and "Asha Rao" in to_doctor[0]["subject"]

    # The doctor turns message emails off: the patient's next message after a read sends none.
    await c.get(f"/messages/threads/{t['id']}", headers=doctor)
    await c.patch("/me/preferences", json={"email_messages": False}, headers=doctor)
    await c.post(f"/messages/threads/{t['id']}/messages", json={"body": "Still dizzy"}, headers=p)
    assert len(to_doctor_messages()) == 1


async def test_patient_downloads_their_data_and_closes_the_account(api: Harness) -> None:
    c = api.client
    p = await onboarded_patient(api, "export.patient@example.com")
    data = (await c.get("/me/export", headers=p)).json()
    assert data["account"]["email"] == "export.patient@example.com"
    assert data["profile"]["first_name"] == "Asha"
    assert set(data) >= {"visits", "medicines", "prescriptions", "tests", "assistant_chats"}

    wrong = await c.post("/me/close", json={"confirm": "yes"}, headers=p)
    assert wrong.status_code == 400
    closed = await c.post("/me/close", json={"confirm": "close"}, headers=p)
    assert closed.status_code == 204
    assert (await c.get("/me", headers=p)).status_code == 401

    did = await approved_doctor(api, "export.doctor@example.com")
    assert did
    doctor = await sign_in(api, "export.doctor@example.com")
    assert (await c.post("/me/close", json={"confirm": "CLOSE"}, headers=doctor)).status_code == 403
    assert (await c.get("/me/export", headers=doctor)).status_code == 403


async def test_verified_doctor_can_change_hours_and_visit_types(api: Harness) -> None:
    c = api.client
    await approved_doctor(api, "hours.doctor@example.com")
    doctor = await sign_in(api, "hours.doctor@example.com")
    mornings = [{"weekday": d, "start": "09:00", "end": "13:00"} for d in range(5)]
    res = await c.put(
        "/doctor/profile/hours", json={"weekly_hours": mornings, "slot_minutes": 20}, headers=doctor
    )
    assert res.status_code == 200, res.text
    assert res.json()["slot_minutes"] == 20 and len(res.json()["weekly_hours"]) == 5
    assert res.json()["verification_status"] == "approved"
    types = await c.put(
        "/doctor/profile/visit-types", json={"consultation_types": ["video"]}, headers=doctor
    )
    assert types.status_code == 200 and types.json()["consultation_types"] == ["video"]
    # Onboarding edits stay locked once verified.
    locked = await c.put(
        "/doctor/onboarding/availability",
        json={"weekly_hours": ALL_WEEK_9_TO_5, "slot_minutes": 30},
        headers=doctor,
    )
    assert locked.status_code == 409

    usage = (await c.get("/copilot/usage", headers=doctor)).json()
    assert usage == {"today_usd": 0.0, "daily_budget_usd": 2.0}
