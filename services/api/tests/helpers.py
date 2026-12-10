"""Shared setup for integration tests: patients who finished onboarding, approved doctors."""

from datetime import UTC, datetime, timedelta

from app.core.timefmt import hospital_tz, today
from app.modules.identity.models import User
from app.modules.practitioners.models import Practitioner
from tests.conftest import Harness, sign_in

ALL_WEEK_9_TO_5 = [{"weekday": d, "start": "09:00", "end": "17:00"} for d in range(7)]


async def onboarded_patient(
    h: Harness, email: str, medicines: list[dict] | None = None
) -> dict[str, str]:
    headers = await sign_in(h, email)
    c = h.client
    assert (await c.post("/me/role", json={"role": "patient"}, headers=headers)).status_code == 200
    await c.put(
        "/patient/onboarding/about",
        json={
            "first_name": "Asha",
            "last_name": "Rao",
            "date_of_birth": "1972-03-14",
            "sex": "female",
        },
        headers=headers,
    )
    await c.put(
        "/patient/onboarding/body", json={"height_cm": 160, "weight_kg": 58}, headers=headers
    )
    await c.put("/patient/onboarding/allergies", json={"no_known_allergies": True}, headers=headers)
    meds = {"medicines": medicines} if medicines else {"no_current_medicines": True}
    await c.put("/patient/onboarding/medicines", json=meds, headers=headers)
    await c.put(
        "/patient/onboarding/consent",
        json={"ai_records": True, "privacy": True, "terms": True},
        headers=headers,
    )
    done = await c.post("/patient/onboarding/complete", headers=headers)
    assert done.status_code == 200, done.text
    return headers


async def approved_doctor(
    h: Harness,
    email: str,
    name: str = "Dr Rohan Mehta",
    specialty: str = "endocrinology",
    slot_minutes: int = 30,
    weekly_hours: list[dict] | None = None,
) -> str:
    async for session in h.session_factory():  # type: ignore[operator]
        user = User(email=email, role="doctor", is_active=True)
        session.add(user)
        await session.flush()
        doctor = Practitioner(
            user_id=user.id,
            full_name=name,
            languages=["English"],
            specialty=specialty,
            qualifications="MBBS, MD",
            years_experience=10,
            hospital="Test Hospital",
            department="OPD",
            consultation_types=["in_person", "video"],
            weekly_hours=weekly_hours or ALL_WEEK_9_TO_5,
            slot_minutes=slot_minutes,
            completed_steps=["about", "specialty", "registration", "practice", "availability"],
            verification_status="approved",
            verified_at=datetime.now(UTC),
        )
        session.add(doctor)
        await session.commit()
        return str(doctor.id)
    raise AssertionError("no session")


def slot_at(days_ahead: int, hour: int, minute: int = 0) -> str:
    """ISO time of a slot `days_ahead` days from today, hospital time."""
    d = today() + timedelta(days=days_ahead)
    return datetime(d.year, d.month, d.day, hour, minute, tzinfo=hospital_tz()).isoformat()
