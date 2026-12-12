"""Medicine cards: pharmacy products an answer names, checked against the patient before
they're shown. A medicine is left out (with the reason) when it matches an allergy,
duplicates something they already take, or the verifier raised a concern about it."""

import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.assistant.llm import MedicineConcern
from app.modules.patients.models import Patient
from app.modules.pharmacy.models import Medicine
from app.modules.pharmacy.service import image_url

MAX_CARDS = 3
_WORD = re.compile(r"[a-z0-9]+")


def allergy_match(texts: list[str], substances: list[str]) -> str | None:
    """Same rule as the prescription writer: the allergy's stem against whole words of the
    medicine's name, generic name and class."""
    haystack = " ".join(t for t in texts if t).lower()
    words = set(_WORD.findall(haystack))
    for substance in substances:
        key = substance.lower().strip()
        if not key:
            continue
        if key in haystack:
            return substance
        first = (_WORD.findall(key) or [""])[0]
        stem = first[:-1] if first.endswith("s") else first
        if len(stem) >= 4 and (stem in words or f"{stem}s" in words):
            return substance
    return None


@dataclass
class Cards:
    cards: list[dict]
    left_out: list[dict]


async def cards_for(
    session: AsyncSession,
    suggested: list[str],
    patient: Patient | None,
    concerns: list[MedicineConcern],
) -> Cards:
    """Cards only for medicines the answer suggests taking (the verifier lists them), never
    for ones it mentions as something to avoid."""
    wanted = [w.lower().strip() for w in suggested if w and w.strip()]
    if not wanted:
        return Cards([], [])
    catalogue = (await session.scalars(select(Medicine).where(Medicine.active.is_(True)))).all()
    mentioned: dict[str, list[Medicine]] = {}
    for m in catalogue:
        generic = m.generic_name.lower()
        if any(generic == w or generic in w or w in generic for w in wanted):
            mentioned.setdefault(generic, []).append(m)
    if not mentioned:
        return Cards([], [])

    allergies = [a.substance for a in patient.allergies] if patient else []
    taking = " ".join(m.name.lower() for m in patient.medicines) if patient else ""
    concern_for = {c.medicine.lower(): c.reason for c in concerns}

    cards: list[dict] = []
    left_out: list[dict] = []
    for generic, options in mentioned.items():
        m = sorted(options, key=lambda x: (x.prescription_only, x.name))[0]
        clash = allergy_match([m.name, m.generic_name, m.drug_class or ""], allergies)
        reason = None
        if clash:
            reason = f"you're allergic to {clash}"
        elif generic in taking:
            reason = "you already take it"
        else:
            reason = next(
                (r for name, r in concern_for.items() if generic in name or name in generic), None
            )
        if reason:
            reason = reason.strip().rstrip(".")
            left_out.append({"name": m.generic_name, "reason": reason[:1].lower() + reason[1:]})
            continue
        if len(cards) < MAX_CARDS:
            cards.append(
                {
                    "id": str(m.id),
                    "name": m.name,
                    "generic_name": m.generic_name,
                    "strength": m.strength,
                    "form": m.form,
                    "pack": m.pack,
                    "drug_class": m.drug_class,
                    "colour": m.colour,
                    "image_url": image_url(m),
                    "image_credit": m.images[0].credit_line if m.images else None,
                    "image_source_url": m.images[0].source_url if m.images else None,
                    "prescription_only": m.prescription_only,
                }
            )
    return Cards(cards, left_out)
