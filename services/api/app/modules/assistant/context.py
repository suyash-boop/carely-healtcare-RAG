"""Patient context: the patient's own records, turned into numbered sources (R1, R2, ...)
the answer can cite. Only read when the patient has allowed the assistant to use their
records, and every read is audited."""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timefmt import date_label, local
from app.modules.clinical.models import Encounter, EncounterStatus, LabOrder, LabResult
from app.modules.clinical.service import active_medicines
from app.modules.patients.models import Patient
from app.modules.tracking.models import Reading


@dataclass
class Record:
    kind: str  # allergies, medicines, conditions, results, visit, readings
    title: str
    text: str


def consented(patient: Patient) -> bool:
    return any(c.kind == "ai_records" and c.granted for c in patient.consents)


async def patient_records(session: AsyncSession, patient: Patient) -> list[Record]:
    out: list[Record] = []

    if patient.allergies:
        lines = [
            f"{a.substance} ({a.category}): {a.severity}"
            + (f", reaction: {a.reaction}" if a.reaction else "")
            for a in patient.allergies
        ]
        out.append(Record("allergies", "Your allergies", "Allergies: " + "; ".join(lines) + "."))
    elif patient.no_known_allergies:
        out.append(Record("allergies", "Your allergies", "The patient has no known allergies."))

    meds = await active_medicines(session, patient)
    if meds:
        lines = [
            ", ".join(
                x
                for x in (
                    m.name,
                    m.dose,
                    m.frequency,
                    m.instructions,
                    f"prescribed by {m.prescribed_by}" if m.prescribed_by else "taken on their own",
                    m.ends_label,
                )
                if x
            )
            for m in meds
        ]
        out.append(
            Record("medicines", "Your medicines", "Current medicines: " + "; ".join(lines) + ".")
        )

    current = [
        c.name for c in patient.conditions if c.status == "current" and c.kind == "condition"
    ]
    past = [c.name for c in patient.conditions if c.status != "current" or c.kind != "condition"]
    if current or past:
        text = "Conditions: " + (", ".join(current) or "none current")
        if past:
            text += ". Past conditions and surgeries: " + ", ".join(past)
        out.append(Record("conditions", "Your conditions", text + "."))

    results = (
        await session.execute(
            select(LabResult, LabOrder)
            .join(LabOrder, LabOrder.id == LabResult.lab_order_id)
            .where(LabResult.patient_id == patient.id)
            .order_by(LabResult.resulted_at.desc())
            .limit(8)
        )
    ).all()
    if results:
        lines = [
            f"{o.test_name} {r.value} {r.unit} on {date_label(local(r.resulted_at).date())} "
            f"({FLAG_WORDS.get(r.flag, r.flag)})"
            for r, o in results
        ]
        out.append(
            Record("results", "Your test results", "Recent test results: " + "; ".join(lines) + ".")
        )

    visit = await session.scalar(
        select(Encounter)
        .where(Encounter.patient_id == patient.id, Encounter.status == EncounterStatus.FINISHED)
        .order_by(Encounter.finished_at.desc())
        .limit(1)
    )
    if visit is not None and (visit.diagnosis or visit.advice):
        when = date_label(local(visit.finished_at or visit.started_at).date())
        parts = [f"Last visit on {when}."]
        if visit.diagnosis:
            parts.append(f"Diagnosis: {visit.diagnosis}.")
        if visit.advice:
            parts.append(f"Doctor's advice: {visit.advice}")
        out.append(Record("visit", "Your last visit", " ".join(parts)))

    readings = (
        await session.scalars(
            select(Reading)
            .where(Reading.patient_id == patient.id)
            .order_by(Reading.recorded_at.desc())
            .limit(6)
        )
    ).all()
    if readings:
        names = {
            "heart_rate": "heart rate",
            "blood_sugar": "blood sugar",
            "sleep": "sleep",
            "blood_pressure": "blood pressure",
            "weight": "weight",
        }
        lines = []
        for r in readings:
            value = f"{r.value:g}/{r.value2:g}" if r.value2 is not None else f"{r.value:g}"
            lines.append(
                f"{names.get(r.kind, r.kind)} {value} on {date_label(local(r.recorded_at).date())}"
            )
        out.append(
            Record(
                "readings",
                "Readings you logged",
                "Readings the patient logged at home: " + "; ".join(lines) + ".",
            )
        )

    return out


FLAG_WORDS = {"high": "high", "low": "low", "normal": "in the typical range"}

PERSONAL_WORDS = {
    "allergies": "allergy list",
    "medicines": "medicines",
    "conditions": "conditions",
    "results": "test results",
    "visit": "last visit",
    "readings": "home readings",
}


def personal_note(kinds: list[str]) -> str | None:
    words = [PERSONAL_WORDS[k] for k in dict.fromkeys(kinds) if k in PERSONAL_WORDS]
    if not words:
        return None
    joined = words[0] if len(words) == 1 else f"{', '.join(words[:-1])} and {words[-1]}"
    return f"Using your {joined}"
