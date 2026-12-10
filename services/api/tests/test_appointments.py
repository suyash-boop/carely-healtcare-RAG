from datetime import datetime, timedelta

from app.modules.scheduling.reminders import send_due_reminders
from tests.conftest import Harness, sign_in
from tests.helpers import approved_doctor, onboarded_patient, slot_at


async def test_patients_see_doctors_with_next_free_slot(api: Harness) -> None:
    await approved_doctor(api, "dr1@example.com")
    h = await onboarded_patient(api, "p1@example.com")
    res = await api.client.get("/doctors", params={"specialty": "endocrinology"}, headers=h)
    assert res.status_code == 200
    [doc] = res.json()
    assert doc["full_name"] == "Dr Rohan Mehta"
    assert doc["specialty_name"] == "Endocrinology"
    assert doc["next_available"] is not None and doc["next_available_label"]


async def test_book_a_slot_and_it_disappears(api: Harness) -> None:
    doctor_id = await approved_doctor(api, "dr2@example.com")
    h = await onboarded_patient(api, "p2@example.com")
    when = slot_at(3, 10, 30)

    res = await api.client.post(
        "/appointments",
        json={
            "doctor_id": doctor_id,
            "starts_at": when,
            "consultation_type": "video",
            "reason": "Sugar follow-up",
        },
        headers=h,
    )
    assert res.status_code == 201, res.text
    appt = res.json()
    assert appt["time_label"] == "10:30"
    assert appt["doctor"]["full_name"] == "Dr Rohan Mehta"
    assert appt["can_change"] is True
    assert "Booked" in api.last_email_to("p2@example.com")["subject"]

    day = datetime.fromisoformat(when).date().isoformat()
    slots = (
        await api.client.get(
            f"/doctors/{doctor_id}/slots", params={"start": day, "days": 1}, headers=h
        )
    ).json()
    labels = [s["time_label"] for s in slots["days"][0]["slots"]]
    assert "10:30" not in labels and "10:00" in labels and "11:00" in labels


async def test_two_patients_cannot_take_the_same_slot(api: Harness) -> None:
    doctor_id = await approved_doctor(api, "dr3@example.com")
    a = await onboarded_patient(api, "p3a@example.com")
    b = await onboarded_patient(api, "p3b@example.com")
    body = {"doctor_id": doctor_id, "starts_at": slot_at(4, 11)}
    assert (await api.client.post("/appointments", json=body, headers=a)).status_code == 201
    res = await api.client.post("/appointments", json=body, headers=b)
    assert res.status_code == 409 and res.json()["error"]["code"] == "slot_taken"


async def test_a_patient_cannot_be_in_two_places_at_once(api: Harness) -> None:
    d1 = await approved_doctor(api, "dr4a@example.com")
    d2 = await approved_doctor(
        api, "dr4b@example.com", name="Dr Sana Qureshi", specialty="orthopaedics"
    )
    h = await onboarded_patient(api, "p4@example.com")
    when = slot_at(5, 15)
    assert (
        await api.client.post("/appointments", json={"doctor_id": d1, "starts_at": when}, headers=h)
    ).status_code == 201
    res = await api.client.post(
        "/appointments", json={"doctor_id": d2, "starts_at": when}, headers=h
    )
    assert res.status_code == 409 and res.json()["error"]["code"] == "patient_busy"


async def test_only_real_future_slots_can_be_booked(api: Harness) -> None:
    doctor_id = await approved_doctor(api, "dr5@example.com")
    h = await onboarded_patient(api, "p5@example.com")
    cases = {
        slot_at(3, 10, 10): "not_a_slot",  # between slots
        slot_at(3, 8): "not_a_slot",  # before hours
        "2020-01-06T10:00:00+05:30": "too_soon",
        slot_at(90, 10): "too_far_ahead",
    }
    for when, code in cases.items():
        res = await api.client.post(
            "/appointments", json={"doctor_id": doctor_id, "starts_at": when}, headers=h
        )
        assert res.status_code == 400 and res.json()["error"]["code"] == code, (when, res.text)
    naive = await api.client.post(
        "/appointments",
        json={"doctor_id": doctor_id, "starts_at": "2030-01-01T10:00:00"},
        headers=h,
    )
    assert naive.status_code == 422


async def test_reschedule_then_cancel(api: Harness) -> None:
    doctor_id = await approved_doctor(api, "dr6@example.com")
    h = await onboarded_patient(api, "p6@example.com")
    appt = (
        await api.client.post(
            "/appointments", json={"doctor_id": doctor_id, "starts_at": slot_at(3, 9)}, headers=h
        )
    ).json()

    moved = await api.client.post(
        f"/appointments/{appt['id']}/reschedule", json={"starts_at": slot_at(6, 16, 30)}, headers=h
    )
    assert moved.status_code == 200 and moved.json()["time_label"] == "16:30"
    assert "Moved" in api.last_email_to("p6@example.com")["subject"]

    cancelled = await api.client.post(
        f"/appointments/{appt['id']}/cancel", json={"reason": "Feeling better"}, headers=h
    )
    assert cancelled.json()["status"] == "cancelled" and cancelled.json()["can_change"] is False
    assert "Cancelled" in api.last_email_to("p6@example.com")["subject"]

    again = await api.client.post(f"/appointments/{appt['id']}/cancel", json={}, headers=h)
    assert again.status_code == 409

    upcoming = (await api.client.get("/appointments", headers=h)).json()
    past = (await api.client.get("/appointments", params={"scope": "past"}, headers=h)).json()
    assert upcoming == [] and [p["status"] for p in past] == ["cancelled"]

    # The cancelled time is free again.
    other = await onboarded_patient(api, "p6b@example.com")
    rebook = await api.client.post(
        "/appointments",
        json={"doctor_id": doctor_id, "starts_at": slot_at(6, 16, 30)},
        headers=other,
    )
    assert rebook.status_code == 201


async def test_people_only_see_their_own_appointments(api: Harness) -> None:
    doctor_id = await approved_doctor(api, "dr7@example.com")
    a = await onboarded_patient(api, "p7a@example.com")
    b = await onboarded_patient(api, "p7b@example.com")
    appt = (
        await api.client.post(
            "/appointments", json={"doctor_id": doctor_id, "starts_at": slot_at(3, 12)}, headers=a
        )
    ).json()
    assert (await api.client.get(f"/appointments/{appt['id']}", headers=b)).status_code == 404
    assert (
        await api.client.post(f"/appointments/{appt['id']}/cancel", json={}, headers=b)
    ).status_code == 404


async def test_patients_must_finish_onboarding_to_book(api: Harness) -> None:
    doctor_id = await approved_doctor(api, "dr8@example.com")
    h = await sign_in(api, "p8@example.com")
    await api.client.post("/me/role", json={"role": "patient"}, headers=h)
    res = await api.client.post(
        "/appointments", json={"doctor_id": doctor_id, "starts_at": slot_at(3, 10)}, headers=h
    )
    assert res.status_code == 400 and res.json()["error"]["code"] == "onboarding_incomplete"


async def test_reminder_is_sent_once_a_day_before(api: Harness) -> None:
    doctor_id = await approved_doctor(api, "dr9@example.com")
    h = await onboarded_patient(api, "p9@example.com")
    appt = (
        await api.client.post(
            "/appointments", json={"doctor_id": doctor_id, "starts_at": slot_at(4, 10)}, headers=h
        )
    ).json()
    starts = datetime.fromisoformat(appt["starts_at"])

    async for session in api.session_factory():  # type: ignore[operator]
        assert await send_due_reminders(session, now=starts - timedelta(hours=30)) == 0
        assert await send_due_reminders(session, now=starts - timedelta(hours=23)) == 1
        assert await send_due_reminders(session, now=starts - timedelta(hours=22)) == 0
    assert "Tomorrow" in api.last_email_to("p9@example.com")["subject"]
