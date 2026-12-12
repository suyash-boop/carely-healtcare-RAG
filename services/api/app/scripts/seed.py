"""Load sample data for local development. Safe to run more than once.

    python -m app.scripts.seed

Each seeder adds its rows only if they aren't there yet.
"""

import asyncio
import json
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import app.models  # noqa: F401  (loads every table, so foreign keys resolve)
from app.core.config import get_settings
from app.core.db import dispose_engine, get_session_factory
from app.modules.identity.models import Role, User
from app.modules.knowledge import ingestion
from app.modules.knowledge import service as knowledge
from app.modules.knowledge.models import EvalSet, SourceDocument
from app.modules.knowledge.parsing import parse_markdown
from app.modules.pharmacy.models import Medicine, MedicineImage
from app.modules.pharmacy.sample_catalogue import SAMPLE_MEDICINES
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


async def seed_medicines(session: AsyncSession) -> str:
    added = 0
    for name, generic, strength, form, pack, rx_only, drug_class, colour in SAMPLE_MEDICINES:
        if await session.scalar(select(Medicine).where(Medicine.name == name)):
            continue
        session.add(
            Medicine(
                name=name,
                generic_name=generic,
                strength=strength,
                form=form,
                pack=pack,
                prescription_only=rx_only,
                drug_class=drug_class,
                colour=colour,
            )
        )
        added += 1
    return f"{added} catalogue medicines added"


SAMPLE_ADMIN = "lab.admin@example.com"


async def seed_admin(session: AsyncSession) -> str:
    """An admin account that verifies doctors and stands in for the lab (sign in by email)."""
    if await session.scalar(select(User).where(User.email == SAMPLE_ADMIN)):
        return "admin already there"
    session.add(User(email=SAMPLE_ADMIN, role=Role.ADMIN, is_active=True))
    return f"admin added ({SAMPLE_ADMIN})"


SAMPLES = Path(__file__).resolve().parents[1] / "modules" / "knowledge" / "samples"


async def seed_knowledge(session: AsyncSession) -> str:
    """Sample documents (ingested now, so this calls the embedding service) and eval sets."""
    collections = await knowledge.ensure_collections(session)
    await session.commit()
    added = 0
    for path in sorted(SAMPLES.glob("*/*.md")):
        key = f"{path.parent.name}/{path.stem}"
        existing = await session.scalar(
            select(SourceDocument).where(SourceDocument.source_key == key)
        )
        if existing is not None:
            if existing.status == "failed":  # e.g. hit a rate limit last time: try again
                await ingestion.ingest(session, existing.id)
                added += 1
            continue
        data = path.read_bytes()
        title = parse_markdown(data.decode("utf-8")).title
        doc = await knowledge.add_source(
            session,
            collections[path.parent.name],
            data,
            path.name,
            "text/markdown",
            title,
            source_key=key,
        )
        await session.commit()
        await ingestion.ingest(session, doc.id)
        added += 1

    sets = json.loads((SAMPLES / "eval.json").read_text(encoding="utf-8"))["sets"]
    for spec in sets:
        existing = await session.scalar(select(EvalSet).where(EvalSet.name == spec["name"]))
        if existing is None:
            session.add(
                EvalSet(
                    name=spec["name"],
                    collection_id=collections[spec["collection"]].id,
                    questions=spec["questions"],
                )
            )
        else:
            existing.questions = spec["questions"]
    await session.commit()
    return f"{added} sample documents ingested, {len(sets)} evaluation sets"


IMAGES = SAMPLES / "images"


def _credits(folder: str) -> dict[str, dict]:
    path = IMAGES / folder / "credits.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


async def seed_images(session: AsyncSession) -> str:
    """Freely licensed pictures (Wikimedia Commons) for catalogue medicines and guideline
    documents: the app loads them from Wikimedia; we keep the address and the credit their
    licences require. Re-running updates them."""
    medicines = 0
    for name, c in _credits("medicines").items():
        medicine = await session.scalar(select(Medicine).where(Medicine.name == name))
        url = c.get("image_url")
        if medicine is None or not url:
            continue
        image = next((i for i in medicine.images if i.external_url), None)
        if image is None:
            for other in medicine.images:  # the licensed photo goes first
                other.position += 1
            image = MedicineImage(content_type="image/jpeg", position=0)
            medicine.images.append(image)
        image.external_url = url
        image.credit = c.get("author") or None
        image.license = c.get("license") or None
        image.license_url = c.get("license_url") or None
        image.source_url = c.get("page_url") or None
        medicines += 1

    guides = 0
    for stem, c in _credits("guidelines").items():
        doc = await session.scalar(
            select(SourceDocument).where(SourceDocument.source_key == f"guidelines/{stem}")
        )
        if doc is None or not c.get("image_url"):
            continue
        doc.image_url = c["image_url"]
        doc.image_alt = c.get("alt") or None
        doc.image_credit = c.get("author") or None
        doc.image_license = c.get("license") or None
        doc.image_license_url = c.get("license_url") or None
        doc.image_source_url = c.get("page_url") or None
        guides += 1
    await session.commit()
    return f"{medicines} medicine photos, {guides} guideline images"


SEEDERS: list[tuple[str, Seeder]] = [
    ("doctors", seed_doctors),
    ("medicines", seed_medicines),
    ("admin", seed_admin),
    ("knowledge", seed_knowledge),
    ("images", seed_images),
]


async def run() -> None:
    async with get_session_factory()() as session:
        for name, seeder in SEEDERS:
            result = await seeder(session)
            print(f"{name}: {result}")
        await session.commit()
    await dispose_engine()


if __name__ == "__main__":
    asyncio.run(run())
