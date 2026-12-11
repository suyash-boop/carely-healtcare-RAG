"""A patient's records as the copilot reads them: short labelled items (R1, R2, ...) that
every summary point and warning must cite. Unlike the patient's assistant, the doctor's
copilot also sees visit notes, vitals and older visits."""

import hashlib
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timefmt import date_label, local, today
from app.modules.clinical.models import (
    Encounter,
    EncounterStatus,
    LabOrder,
    LabResult,
    Prescription,
    VitalSigns,
)
from app.modules.clinical.service import active_medicines, age_on
from app.modules.patients.models import Patient
from app.modules.practitioners.models import Practitioner
from app.modules.tracking.models import Reading


@dataclass
class Item:
    label: str
    title: str
    text: str

    def block(self) -> str:
        return f"[{self.label}] {self.title}\n{self.text}"

    def out(self) -> dict:
        return {"label": self.label, "title": self.title, "text": self.text}


def _d(dt) -> str:  # type: ignore[no-untyped-def]
    return date_label(local(dt).date())


async def clinical_records(session: AsyncSession, patient: Patient) -> list[Item]:
    parts: list[tuple[str, str]] = []

    age = age_on(patient.date_of_birth, today())
    basics = [
        f"Age {age}" if age is not None else None,
        f"sex {patient.sex}" if patient.sex else None,
        f"height {patient.height_cm:g} cm" if patient.height_cm else None,
        f"weight {patient.weight_kg:g} kg" if patient.weight_kg else None,
        f"blood group {patient.blood_group}" if patient.blood_group else None,
    ]
    if any(basics):
        parts.append(("Basics", ", ".join(b for b in basics if b) + "."))

    if patient.allergies:
        lines = [
            f"{a.substance} ({a.category}), {a.severity}"
            + (f", reaction: {a.reaction}" if a.reaction else "")
            for a in patient.allergies
        ]
        parts.append(("Allergies", "; ".join(lines) + "."))
    elif patient.no_known_allergies:
        parts.append(("Allergies", "No known allergies."))
    else:
        parts.append(("Allergies", "Allergies not recorded."))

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
                    f"prescribed by {m.prescribed_by}" if m.prescribed_by else "patient-reported",
                    m.ends_label,
                )
                if x
            )
            for m in meds
        ]
        parts.append(("Current medicines", "; ".join(lines) + "."))
    elif patient.no_current_medicines:
        parts.append(("Current medicines", "Takes no regular medicines."))

    current = [
        c.name for c in patient.conditions if c.status == "current" and c.kind == "condition"
    ]
    other = [
        f"{c.name} ({'past' if c.status != 'current' else c.kind})"
        for c in patient.conditions
        if not (c.status == "current" and c.kind == "condition")
    ]
    if current:
        parts.append(("Active conditions", ", ".join(current) + "."))
    if other:
        parts.append(("Past conditions, surgeries and family history", ", ".join(other) + "."))

    lifestyle = [
        f"smoking: {patient.smoking}" if patient.smoking else None,
        f"alcohol: {patient.alcohol}" if patient.alcohol else None,
        f"activity: {patient.activity}" if patient.activity else None,
    ]
    if any(lifestyle):
        parts.append(("Lifestyle", ", ".join(x for x in lifestyle if x) + "."))

    results = (
        await session.execute(
            select(LabResult, LabOrder)
            .join(LabOrder, LabOrder.id == LabResult.lab_order_id)
            .where(LabResult.patient_id == patient.id)
            .order_by(LabResult.resulted_at.desc())
            .limit(20)
        )
    ).all()
    if results:
        lines = []
        for r, o in results:
            rng = (
                f", range {r.range_low:g} to {r.range_high:g}"
                if r.range_low is not None and r.range_high is not None
                else ""
            )
            lines.append(
                f"{o.test_name} {r.value:g} {r.unit} ({r.flag}{rng}) on {_d(r.resulted_at)}"
            )
        parts.append(("Lab results, newest first", "; ".join(lines) + "."))

    vitals = (
        await session.scalars(
            select(VitalSigns)
            .where(VitalSigns.patient_id == patient.id)
            .order_by(VitalSigns.recorded_at.desc())
            .limit(6)
        )
    ).all()
    if vitals:
        lines = []
        for v in vitals:
            bits = [
                f"BP {v.systolic}/{v.diastolic}" if v.systolic and v.diastolic else None,
                f"HR {v.heart_rate}" if v.heart_rate else None,
                f"temp {v.temperature_c:g} °C" if v.temperature_c else None,
                f"SpO2 {v.spo2}%" if v.spo2 else None,
                f"RR {v.respiratory_rate}" if v.respiratory_rate else None,
                f"weight {v.weight_kg:g} kg" if v.weight_kg else None,
            ]
            lines.append(f"{_d(v.recorded_at)}: " + ", ".join(b for b in bits if b))
        parts.append(("Clinic vitals, newest first", "; ".join(lines) + "."))

    readings = (
        await session.scalars(
            select(Reading)
            .where(Reading.patient_id == patient.id)
            .order_by(Reading.recorded_at.desc())
            .limit(10)
        )
    ).all()
    if readings:
        lines = []
        for r in readings:
            value = f"{r.value:g}/{r.value2:g}" if r.value2 is not None else f"{r.value:g}"
            lines.append(f"{r.kind.replace('_', ' ')} {value} on {_d(r.recorded_at)}")
        parts.append(("Home readings logged by the patient", "; ".join(lines) + "."))

    encounters = (
        await session.scalars(
            select(Encounter)
            .where(Encounter.patient_id == patient.id, Encounter.status == EncounterStatus.FINISHED)
            .order_by(Encounter.finished_at.desc())
            .limit(8)
        )
    ).all()
    for e in encounters:
        doc = await session.get(Practitioner, e.practitioner_id)
        bits = [
            f"Complaint: {e.complaint}." if e.complaint else None,
            f"Notes: {e.notes}" if e.notes else None,
            f"Diagnosis: {e.diagnosis}." if e.diagnosis else None,
            f"Advice: {e.advice}" if e.advice else None,
        ]
        text = " ".join(b for b in bits if b) or "No notes recorded."
        who = doc.full_name if doc and doc.full_name else "a doctor"
        parts.append((f"Visit on {_d(e.finished_at or e.started_at)} with {who}", text))

    rxs = (
        await session.scalars(
            select(Prescription)
            .where(Prescription.patient_id == patient.id)
            .order_by(Prescription.signed_at.desc())
            .limit(6)
        )
    ).all()
    if rxs:
        lines = []
        for rx in rxs:
            items = ", ".join(f"{i.name} {i.dose} {i.frequency}" for i in rx.items)
            lines.append(f"{_d(rx.signed_at)}: {items}")
        parts.append(("Prescriptions signed, newest first", "; ".join(lines) + "."))

    return [Item(f"R{i}", title, text) for i, (title, text) in enumerate(parts, start=1)]


def fingerprint(items: list[Item]) -> str:
    h = hashlib.sha256()
    for it in items:
        h.update(it.title.encode())
        h.update(b"\0")
        h.update(it.text.encode())
        h.update(b"\1")
    return h.hexdigest()


def material(items: list[Item]) -> str:
    return "PATIENT RECORDS:\n\n" + "\n\n".join(it.block() for it in items)
