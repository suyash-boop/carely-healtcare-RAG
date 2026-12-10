"""Doctor side and clinical records: queue, chart access, running a visit, prescriptions,
lab tests, and what the patient sees afterwards."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.modules.identity.models import User
from app.modules.patients.models import Patient
from app.modules.pharmacy.models import Medicine
from app.modules.scheduling.models import Appointment
from tests.conftest import Harness, sign_in
from tests.helpers import approved_doctor, db, onboarded_patient


async def _patient_id(h: Harness, email: str) -> str:
    async with db(h) as s:
        user = await s.scalar(select(User).where(User.email == email))
        assert user is not None
        patient = await s.scalar(select(Patient).where(Patient.user_id == user.id))
        assert patient is not None
        return str(patient.id)


async def _appointment(
    h: Harness, patient_id: str, doctor_id: str, starts_at: datetime, status: str = "booked"
) -> str:
    """Puts a visit straight into the database (booking rules are tested elsewhere)."""
    async with db(h) as s:
        appt = Appointment(
            patient_id=patient_id,
            practitioner_id=doctor_id,
            starts_at=starts_at,
            ends_at=starts_at + timedelta(minutes=30),
            status=status,
            consultation_type="in_person",
            reason="Sugar has been high",
        )
        s.add(appt)
        await s.commit()
        return str(appt.id)


async def _medicine(h: Harness, name: str, generic: str, drug_class: str) -> str:
    async with db(h) as s:
        m = Medicine(
            name=name,
            generic_name=generic,
            strength="500 mg",
            form="tablet",
            pack="Strip of 10",
            prescription_only=True,
            drug_class=drug_class,
            colour="#2F855A",
        )
        s.add(m)
        await s.commit()
        return str(m.id)


async def _admin(h: Harness, email: str) -> dict[str, str]:
    async with db(h) as s:
        s.add(User(email=email, role="admin", is_active=True))
        await s.commit()
    return await sign_in(h, email)


def _now() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


@pytest.fixture
async def visit_today(api: Harness) -> SimpleNamespace:
    patient = await onboarded_patient(api, "asha.clinic@example.com")
    pid = await _patient_id(api, "asha.clinic@example.com")
    doctor_id = await approved_doctor(api, "rohan.clinic@example.com")
    doctor = await sign_in(api, "rohan.clinic@example.com")
    appt = await _appointment(api, pid, doctor_id, _now())
    return SimpleNamespace(
        patient=patient, patient_id=pid, doctor=doctor, doctor_id=doctor_id, appt=appt
    )


async def test_doctor_runs_a_visit_and_patient_sees_it(
    api: Harness, visit_today: SimpleNamespace
) -> None:
    c, v = api.client, visit_today

    today = await c.get("/doctor/today", headers=v.doctor)
    assert today.status_code == 200, today.text
    [queued] = today.json()["visits"]
    assert queued["patient"]["full_name"] == "Asha Rao"
    assert queued["phase"] in ("now", "late", "upcoming")

    mine = (await c.get("/doctor/patients", headers=v.doctor)).json()
    assert [p["patient"]["id"] for p in mine] == [v.patient_id]

    started = await c.post(f"/doctor/appointments/{v.appt}/start", headers=v.doctor)
    assert started.status_code == 200, started.text
    enc = started.json()
    assert enc["status"] == "in_progress"
    assert enc["complaint"] == "Sugar has been high"
    # Starting again reopens the same visit.
    again = await c.post(f"/doctor/appointments/{v.appt}/start", headers=v.doctor)
    assert again.json()["id"] == enc["id"]

    notes = await c.patch(
        f"/doctor/encounters/{enc['id']}",
        json={
            "diagnosis": "Type 2 diabetes, poorly controlled",
            "advice": "Walk 30 minutes daily.",
        },
        headers=v.doctor,
    )
    assert notes.status_code == 200
    vitals = await c.post(
        f"/doctor/encounters/{enc['id']}/vitals",
        json={"systolic": 132, "diastolic": 86, "heart_rate": 78},
        headers=v.doctor,
    )
    assert vitals.status_code == 200, vitals.text
    assert vitals.json()["vitals"][0]["systolic"] == 132

    med_id = await _medicine(api, "Metformin 500 mg tablet", "Metformin", "Diabetes (biguanide)")
    found = (await c.get("/pharmacy/medicines?q=metf", headers=v.doctor)).json()
    assert [m["id"] for m in found] == [med_id]

    rx = await c.post(
        f"/doctor/encounters/{enc['id']}/prescriptions",
        json={
            "items": [
                {
                    "medicine_id": med_id,
                    "dose": "1 tablet",
                    "frequency": "Twice a day",
                    "duration_days": 30,
                    "instructions": "After food",
                }
            ]
        },
        headers=v.doctor,
    )
    assert rx.status_code == 201, rx.text
    labs = await c.post(
        f"/doctor/encounters/{enc['id']}/lab-orders",
        json={"tests": ["hba1c", "fbs"], "priority": "routine"},
        headers=v.doctor,
    )
    assert labs.status_code == 201
    assert [o["test_name"] for o in labs.json()["lab_orders"]] == ["HbA1c", "Fasting blood sugar"]

    # The patient sees nothing until the doctor finishes the visit.
    early = (await c.get(f"/patient/visits/{v.appt}/summary", headers=v.patient)).json()
    assert early["finished"] is False and early["advice"] is None

    done = await c.post(f"/doctor/encounters/{enc['id']}/finish", headers=v.doctor)
    assert done.status_code == 200 and done.json()["status"] == "finished"
    email = api.last_email_to("asha.clinic@example.com")
    assert email["subject"] == "Your visit summary from Dr Rohan Mehta"
    assert "diabetes" not in email["text"].lower()  # no clinical details by email

    locked = await c.patch(
        f"/doctor/encounters/{enc['id']}", json={"advice": "x"}, headers=v.doctor
    )
    assert locked.status_code == 409

    # Patient side
    summary = (await c.get(f"/patient/visits/{v.appt}/summary", headers=v.patient)).json()
    assert summary["finished"] is True
    assert summary["advice"] == "Walk 30 minutes daily."
    assert summary["vitals"]["heart_rate"] == 78
    assert summary["prescriptions"][0]["items"][0]["name"] == "Metformin 500 mg tablet"

    appt = (await c.get(f"/appointments/{v.appt}", headers=v.patient)).json()
    assert appt["status"] == "completed"

    meds = (await c.get("/patient/medicines", headers=v.patient)).json()
    [metformin] = [m for m in meds if m["source"] == "prescribed"]
    assert metformin["prescribed_by"] == "Dr Rohan Mehta"
    assert metformin["instructions"] == "After food"
    assert metformin["ends_label"] is not None

    today_doses = (await c.get("/patient/medicines/today", headers=v.patient)).json()
    assert [(m["name"], m["doses_per_day"]) for m in today_doses] == [
        ("Metformin 500 mg tablet", 2)
    ]
    labs_list = (await c.get("/patient/labs", headers=v.patient)).json()
    assert {o["status"] for o in labs_list} == {"ordered"}

    # Re-saving the patient's own medicine list keeps what the doctor prescribed.
    await c.put(
        "/patient/onboarding/medicines",
        json={"medicines": [{"name": "Vitamin D", "dose": None, "frequency": "Once a day"}]},
        headers=v.patient,
    )
    names = {m["name"] for m in (await c.get("/patient/medicines", headers=v.patient)).json()}
    assert names == {"Metformin 500 mg tablet", "Vitamin D"}

    chart = (await c.get(f"/doctor/patients/{v.patient_id}", headers=v.doctor)).json()
    assert chart["encounters"][0]["diagnosis"] == "Type 2 diabetes, poorly controlled"
    assert chart["today_visit"] is None  # finished visits leave today's to-do list


async def test_lab_results_wait_in_the_doctors_queue(
    api: Harness, visit_today: SimpleNamespace
) -> None:
    c, v = api.client, visit_today
    enc = (await c.post(f"/doctor/appointments/{v.appt}/start", headers=v.doctor)).json()
    orders = (
        await c.post(
            f"/doctor/encounters/{enc['id']}/lab-orders",
            json={"tests": ["hba1c", "tsh"]},
            headers=v.doctor,
        )
    ).json()["lab_orders"]
    hba1c, tsh = orders

    lab = await _admin(api, "lab.desk@example.com")
    pending = (await c.get("/admin/lab/orders", headers=lab)).json()
    assert {o["id"] for o in pending} == {hba1c["id"], tsh["id"]}

    res = await c.post(f"/admin/lab/orders/{hba1c['id']}/result", json={"value": 8.2}, headers=lab)
    assert res.status_code == 200, res.text
    assert res.json()["result"]["flag"] == "high"
    dup = await c.post(f"/admin/lab/orders/{hba1c['id']}/result", json={"value": 7}, headers=lab)
    assert dup.status_code == 409

    queue = (await c.get("/doctor/today", headers=v.doctor)).json()["results"]
    assert [(r["test_name"], r["flag"]) for r in queue] == [("HbA1c", "high")]
    seen = await c.post(f"/doctor/lab-results/{queue[0]['result_id']}/review", headers=v.doctor)
    assert seen.status_code == 204
    assert (await c.get("/doctor/today", headers=v.doctor)).json()["results"] == []

    # A result the ordering doctor types in themself doesn't wait for review.
    own = await c.post(
        f"/doctor/lab-orders/{tsh['id']}/result", json={"value": 2.1}, headers=v.doctor
    )
    assert own.json()["result"] == {**own.json()["result"], "flag": "normal", "reviewed": True}
    assert (await c.get("/doctor/today", headers=v.doctor)).json()["results"] == []

    mine = (await c.get("/patient/labs", headers=v.patient)).json()
    assert {o["test_code"]: o["result"]["value"] for o in mine} == {"hba1c": 8.2, "tsh": 2.1}


async def test_doctors_only_see_their_own_patients(
    api: Harness, visit_today: SimpleNamespace
) -> None:
    c, v = api.client, visit_today
    await approved_doctor(api, "other.doc@example.com", name="Dr Other")
    other = await sign_in(api, "other.doc@example.com")
    assert (await c.get(f"/doctor/patients/{v.patient_id}", headers=other)).status_code == 404
    assert (await c.get("/doctor/patients", headers=other)).json() == []
    assert (await c.post(f"/doctor/appointments/{v.appt}/start", headers=other)).status_code == 404

    # A doctor still waiting for verification can't open records at all.
    pending = await sign_in(api, "new.doc@example.com")
    await c.post("/me/role", json={"role": "doctor"}, headers=pending)
    blocked = await c.get("/doctor/today", headers=pending)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "not_verified"

    # Patients can't use doctor endpoints.
    assert (await c.get("/doctor/today", headers=v.patient)).status_code == 403


async def test_cancelled_visit_does_not_grant_access(api: Harness) -> None:
    c = api.client
    await onboarded_patient(api, "cancel.pt@example.com")
    pid = await _patient_id(api, "cancel.pt@example.com")
    doctor_id = await approved_doctor(api, "cancel.doc@example.com")
    doctor = await sign_in(api, "cancel.doc@example.com")
    await _appointment(api, pid, doctor_id, _now() + timedelta(days=2), status="cancelled")
    assert (await c.get(f"/doctor/patients/{pid}", headers=doctor)).status_code == 404


async def test_visit_can_only_start_on_its_day(api: Harness) -> None:
    c = api.client
    await onboarded_patient(api, "later.pt@example.com")
    pid = await _patient_id(api, "later.pt@example.com")
    doctor_id = await approved_doctor(api, "later.doc@example.com")
    doctor = await sign_in(api, "later.doc@example.com")
    appt = await _appointment(api, pid, doctor_id, _now() + timedelta(days=2))
    res = await c.post(f"/doctor/appointments/{appt}/start", headers=doctor)
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "not_today"
    week = (await c.get("/doctor/today", headers=doctor)).json()["week"]
    assert [w["appointment_id"] for w in week] == [appt]


async def test_vitals_and_prescriptions_are_validated(
    api: Harness, visit_today: SimpleNamespace
) -> None:
    c, v = api.client, visit_today
    enc = (await c.post(f"/doctor/appointments/{v.appt}/start", headers=v.doctor)).json()
    url = f"/doctor/encounters/{enc['id']}"
    assert (await c.post(f"{url}/vitals", json={}, headers=v.doctor)).status_code == 422
    bp = await c.post(f"{url}/vitals", json={"systolic": 80, "diastolic": 90}, headers=v.doctor)
    assert bp.status_code == 422
    bad_freq = await c.post(
        f"{url}/prescriptions",
        json={"items": [{"name": "Something", "dose": "1", "frequency": "Hourly"}]},
        headers=v.doctor,
    )
    assert bad_freq.status_code == 422
    unknown_test = await c.post(f"{url}/lab-orders", json={"tests": ["xyz"]}, headers=v.doctor)
    assert unknown_test.status_code == 422


async def test_doctor_opens_a_patients_report_by_link(
    api: Harness, visit_today: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    c, v = api.client, visit_today
    stored: dict[str, bytes] = {}

    class Body:
        def __init__(self, data: bytes) -> None:
            self.data = data

        def stream(self, _size: int):  # type: ignore[no-untyped-def]
            yield self.data

        def close(self) -> None: ...

        def release_conn(self) -> None: ...

    storage = SimpleNamespace(
        put_object=lambda bucket, key, data, length, content_type: stored.__setitem__(
            key, data.read()
        ),
        get_object=lambda bucket, key: Body(stored[key]),
    )
    monkeypatch.setattr("app.modules.documents.service.get_storage", lambda: storage)

    up = await c.post(
        "/documents",
        files={"file": ("hba1c.pdf", b"%PDF-1.4 report", "application/pdf")},
        data={"kind": "report"},
        headers=v.patient,
    )
    assert up.status_code == 201, up.text
    doc_id = up.json()["id"]
    reports = (await c.get("/patient/reports", headers=v.patient)).json()
    assert [r["id"] for r in reports] == [doc_id]

    chart = (await c.get(f"/doctor/patients/{v.patient_id}", headers=v.doctor)).json()
    assert [r["filename"] for r in chart["reports"]] == ["hba1c.pdf"]
    link = (await c.post(f"/documents/{doc_id}/link", headers=v.doctor)).json()
    opened = await c.get(link["url"])
    assert opened.status_code == 200
    assert opened.content == b"%PDF-1.4 report"
    # A link is for one document only.
    other = link["url"].replace(doc_id, "00000000-0000-0000-0000-000000000000")
    assert (await c.get(other)).status_code == 401

    await approved_doctor(api, "stranger.doc@example.com", name="Dr Stranger")
    stranger = await sign_in(api, "stranger.doc@example.com")
    assert (await c.post(f"/documents/{doc_id}/link", headers=stranger)).status_code == 403
