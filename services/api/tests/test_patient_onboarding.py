from tests.conftest import Harness, sign_in


async def _patient(api: Harness, email: str = "patient@example.com") -> dict[str, str]:
    headers = await sign_in(api, email)
    assert (
        await api.client.post("/me/role", json={"role": "patient"}, headers=headers)
    ).status_code == 200
    return headers


async def test_full_patient_onboarding(api: Harness) -> None:
    h = await _patient(api)
    c = api.client

    state = (await c.get("/patient/onboarding", headers=h)).json()
    assert state["next_step"] == "about" and not state["is_complete"]

    r = await c.put(
        "/patient/onboarding/about",
        json={
            "first_name": " Vikram ",
            "last_name": "Nair",
            "date_of_birth": "1965-03-14",
            "sex": "male",
            "preferred_language": "hi",
        },
        headers=h,
    )
    assert r.status_code == 200 and r.json()["first_name"] == "Vikram"
    assert (
        await c.put(
            "/patient/onboarding/body",
            json={"height_cm": 172, "weight_kg": 78.5, "blood_group": "B+"},
            headers=h,
        )
    ).status_code == 200
    assert (await c.post("/patient/onboarding/skip/history", headers=h)).status_code == 200
    r = await c.put(
        "/patient/onboarding/allergies",
        json={
            "allergies": [
                {
                    "substance": "Penicillin",
                    "category": "medicine",
                    "reaction": "Rash",
                    "severity": "severe",
                }
            ]
        },
        headers=h,
    )
    assert r.json()["allergies"][0]["severity"] == "severe"
    assert (
        await c.put(
            "/patient/onboarding/medicines",
            json={
                "medicines": [{"name": "Telmisartan", "dose": "40 mg", "frequency": "Once daily"}]
            },
            headers=h,
        )
    ).status_code == 200
    assert (await c.post("/patient/onboarding/skip/lifestyle", headers=h)).status_code == 200
    assert (
        await c.put(
            "/patient/onboarding/emergency-contact",
            json={"name": "Meena Nair", "relationship": "Wife", "phone": "+91 98765 43210"},
            headers=h,
        )
    ).status_code == 200
    r = await c.put(
        "/patient/onboarding/consent",
        json={"ai_records": True, "privacy": True, "terms": True},
        headers=h,
    )
    assert r.json()["next_step"] is None

    done = await c.post("/patient/onboarding/complete", headers=h)
    assert done.status_code == 200 and done.json()["is_complete"]
    assert (await c.get("/me", headers=h)).json()["status"] == "complete"


async def test_cannot_complete_with_required_steps_missing(api: Harness) -> None:
    h = await _patient(api, "p2@example.com")
    r = await api.client.post("/patient/onboarding/complete", headers=h)
    assert r.status_code == 400
    assert r.json()["error"]["details"]["missing"] == [
        "about",
        "body",
        "allergies",
        "medicines",
        "consent",
    ]


async def test_required_steps_cannot_be_skipped(api: Harness) -> None:
    h = await _patient(api, "p3@example.com")
    r = await api.client.post("/patient/onboarding/skip/allergies", headers=h)
    assert r.status_code == 400 and r.json()["error"]["code"] == "step_required"


async def test_allergies_must_be_a_clear_answer(api: Harness) -> None:
    h = await _patient(api, "p4@example.com")
    both = {
        "no_known_allergies": True,
        "allergies": [{"substance": "Peanuts", "category": "food", "severity": "mild"}],
    }
    assert (
        await api.client.put("/patient/onboarding/allergies", json=both, headers=h)
    ).status_code == 422
    neither = {"no_known_allergies": False, "allergies": []}
    assert (
        await api.client.put("/patient/onboarding/allergies", json=neither, headers=h)
    ).status_code == 422
    none = {"no_known_allergies": True}
    assert (
        await api.client.put("/patient/onboarding/allergies", json=none, headers=h)
    ).status_code == 200


async def test_privacy_and_terms_are_required(api: Harness) -> None:
    h = await _patient(api, "p5@example.com")
    c = api.client
    await c.put(
        "/patient/onboarding/about",
        json={"first_name": "A", "last_name": "B", "date_of_birth": "1990-01-01", "sex": "female"},
        headers=h,
    )
    await c.put("/patient/onboarding/body", json={"height_cm": 160, "weight_kg": 55}, headers=h)
    await c.put("/patient/onboarding/allergies", json={"no_known_allergies": True}, headers=h)
    await c.put("/patient/onboarding/medicines", json={"no_current_medicines": True}, headers=h)
    await c.put(
        "/patient/onboarding/consent",
        json={"ai_records": False, "privacy": True, "terms": False},
        headers=h,
    )
    r = await c.post("/patient/onboarding/complete", headers=h)
    assert r.status_code == 400 and r.json()["error"]["code"] == "consent_required"


async def test_future_birth_date_is_rejected(api: Harness) -> None:
    h = await _patient(api, "p6@example.com")
    r = await api.client.put(
        "/patient/onboarding/about",
        json={"first_name": "A", "last_name": "B", "date_of_birth": "2999-01-01", "sex": "female"},
        headers=h,
    )
    assert r.status_code == 422


async def test_doctors_cannot_use_patient_onboarding(api: Harness) -> None:
    h = await sign_in(api, "doc@example.com")
    await api.client.post("/me/role", json={"role": "doctor"}, headers=h)
    assert (await api.client.get("/patient/onboarding", headers=h)).status_code == 403
