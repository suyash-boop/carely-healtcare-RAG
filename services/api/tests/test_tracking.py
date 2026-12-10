from app.modules.tracking.service import doses_per_day
from tests.conftest import Harness
from tests.helpers import approved_doctor, onboarded_patient, slot_at


def test_doses_per_day_from_frequency() -> None:
    assert doses_per_day("Once a day") == 1
    assert doses_per_day("Twice a day") == 2
    assert doses_per_day("Three times a day") == 3
    assert doses_per_day("When needed") == 0
    assert doses_per_day(None) == 1


async def test_home_shows_name_next_visit_readings_and_doses(api: Harness) -> None:
    doctor_id = await approved_doctor(api, "drh@example.com")
    h = await onboarded_patient(
        api,
        "home@example.com",
        medicines=[
            {"name": "Metformin", "dose": "500 mg", "frequency": "Twice a day"},
            {"name": "Paracetamol", "frequency": "When needed"},
        ],
    )
    c = api.client

    empty = (await c.get("/patient/home", headers=h)).json()
    assert empty["first_name"] == "Asha" and empty["next_visit"] is None
    assert empty["doses"] == {"taken": 0, "planned": 2, "days": 1}
    assert all(v is None for v in empty["latest"].values())

    await c.post(
        "/appointments", json={"doctor_id": doctor_id, "starts_at": slot_at(2, 10)}, headers=h
    )
    assert (
        await c.post("/patient/readings", json={"kind": "heart_rate", "value": 72}, headers=h)
    ).status_code == 201
    assert (
        await c.post(
            "/patient/readings",
            json={"kind": "blood_pressure", "value": 132, "value2": 84},
            headers=h,
        )
    ).status_code == 201
    assert (
        await c.post("/patient/readings", json={"kind": "sleep", "value": 465}, headers=h)
    ).status_code == 201

    today = (await c.get("/patient/medicines/today", headers=h)).json()
    metformin = next(m for m in today if m["name"] == "Metformin")
    assert metformin["doses_per_day"] == 2 and metformin["taken_today"] == 0
    after = (await c.post(f"/patient/medicines/{metformin['id']}/doses", headers=h)).json()
    assert next(m for m in after if m["name"] == "Metformin")["taken_today"] == 1

    home = (await c.get("/patient/home", headers=h)).json()
    assert home["next_visit"]["doctor"]["full_name"] == "Dr Rohan Mehta"
    assert home["latest"]["heart_rate"]["value"] == 72
    assert home["latest"]["blood_pressure"]["value2"] == 84
    assert home["latest"]["sleep"]["value"] == 465
    assert home["latest"]["blood_sugar"] is None
    assert home["doses"] == {"taken": 1, "planned": 2, "days": 1}


async def test_cannot_log_more_doses_than_planned_and_can_undo(api: Harness) -> None:
    h = await onboarded_patient(
        api, "dose@example.com", medicines=[{"name": "Telmisartan", "frequency": "Once a day"}]
    )
    med = (await api.client.get("/patient/medicines/today", headers=h)).json()[0]
    assert (
        await api.client.post(f"/patient/medicines/{med['id']}/doses", headers=h)
    ).status_code == 200
    extra = await api.client.post(f"/patient/medicines/{med['id']}/doses", headers=h)
    assert extra.status_code == 400 and extra.json()["error"]["code"] == "all_doses_taken"
    undone = (
        await api.client.delete(f"/patient/medicines/{med['id']}/doses/last", headers=h)
    ).json()
    assert undone[0]["taken_today"] == 0


async def test_readings_are_checked_for_typos(api: Harness) -> None:
    h = await onboarded_patient(api, "read@example.com")
    bad = [
        {"kind": "heart_rate", "value": 720},
        {"kind": "blood_pressure", "value": 120},
        {"kind": "blood_pressure", "value": 80, "value2": 120},
        {"kind": "blood_sugar", "value": 5000},
        {"kind": "mood", "value": 3},
    ]
    for body in bad:
        assert (
            await api.client.post("/patient/readings", json=body, headers=h)
        ).status_code == 422, body
    future = await api.client.post(
        "/patient/readings",
        json={"kind": "heart_rate", "value": 70, "recorded_at": "2999-01-01T00:00:00Z"},
        headers=h,
    )
    assert future.status_code == 400
