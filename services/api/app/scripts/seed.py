"""Load sample data for local development. Safe to run more than once.

    python -m app.scripts.seed

Each seeder adds its rows only if they aren't there yet.
"""

import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import app.models  # noqa: F401  (loads every table, so foreign keys resolve)
from app.core.config import get_settings
from app.core.db import dispose_engine, get_session_factory
from app.modules.identity.models import Role, User
from app.modules.practitioners.models import Practitioner, VerificationStatus

Seeder = Callable[[AsyncSession], Awaitable[str]]

WEEKDAYS_9_TO_1 = [{"weekday": d, "start": "09:00", "end": "13:00"} for d in range(5)]

SAMPLE_DOCTORS = [
    {
        "email": "rohan.mehta@example.com",
        "full_name": "Dr Rohan Mehta",
        "specialty": "endocrinology",
        "qualifications": "MBBS, MD (Medicine), DM (Endocrinology)",
        "years_experience": 14,
        "department": "Endocrinology",
    },
    {
        "email": "sana.qureshi@example.com",
        "full_name": "Dr Sana Qureshi",
        "specialty": "orthopaedics",
        "qualifications": "MBBS, MS (Orthopaedics)",
        "years_experience": 9,
        "department": "Orthopaedics",
    },
    {
        "email": "meera.iyer@example.com",
        "full_name": "Dr Meera Iyer",
        "specialty": "general_medicine",
        "qualifications": "MBBS, MD (Internal medicine)",
        "years_experience": 11,
        "department": "General medicine",
    },
]


async def seed_doctors(session: AsyncSession) -> str:
    added = 0
    for d in SAMPLE_DOCTORS:
        if await session.scalar(select(User).where(User.email == d["email"])):
            continue
        user = User(email=d["email"], role=Role.DOCTOR, is_active=True)
        session.add(user)
        await session.flush()
        session.add(
            Practitioner(
                user_id=user.id,
                full_name=d["full_name"],
                languages=["English", "Hindi"],
                specialty=d["specialty"],
                qualifications=d["qualifications"],
                years_experience=d["years_experience"],
                registration_number="SAMPLE-0000",
                registration_council="Sample medical council",
                hospital=get_settings().hospital_name,
                department=d["department"],
                consultation_types=["in_person", "video"],
                weekly_hours=WEEKDAYS_9_TO_1,
                slot_minutes=15,
                completed_steps=["about", "specialty", "registration", "practice", "availability"],
                verification_status=VerificationStatus.APPROVED,
                submitted_at=datetime.now(UTC),
                verified_at=datetime.now(UTC),
            )
        )
        added += 1
    return f"{added} sample doctors added"


SEEDERS: list[tuple[str, Seeder]] = [("doctors", seed_doctors)]


async def run() -> None:
    async with get_session_factory()() as session:
        for name, seeder in SEEDERS:
            result = await seeder(session)
            print(f"{name}: {result}")
        await session.commit()
    await dispose_engine()


if __name__ == "__main__":
    asyncio.run(run())
