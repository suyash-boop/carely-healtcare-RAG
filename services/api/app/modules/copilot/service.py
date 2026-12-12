"""The doctor copilot: cited patient summaries, prescription checks before signing, drafts
the doctor edits (visit write-ups, shift handovers, replies to patients), and the queue of
patients' chats that need a doctor.

Rules:
- It works only for patients in the doctor's care who allowed AI use of their records
  (the same consent as the patient's assistant).
- Every summary point and warning cites the records or references it rests on, and the
  summary is checked sentence by sentence; points the checker can't support are removed.
- Nothing is sent, signed or saved for the patient without the doctor doing it.
- Spending is capped per day, separately from the patients' assistant.
"""

import re
import uuid
from datetime import UTC, datetime

from sqlalchemy import case, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, NotFoundError
from app.core.timefmt import time_label, when_label
from app.modules.assistant.context import consented
from app.modules.assistant.llm import AssistantUnavailable, Usage, get_brain
from app.modules.assistant.models import ChatMessage, LlmUsage
from app.modules.assistant.service import spent_today
from app.modules.audit.service import record
from app.modules.clinical.models import Encounter, EncounterStatus
from app.modules.clinical.service import (
    CARE_STATUSES,
    _encounter_out,
    _own_encounter,
    _patient_in_care,
    doctor_for,
    doctor_today,
    full_name,
    items_fingerprint,
    patient_brief,
)
from app.modules.copilot import records as rec
from app.modules.copilot.llm import CopilotBrain, CopilotUnavailable, Point, get_copilot
from app.modules.copilot.models import (
    CopilotDraft,
    CopilotSummary,
    DraftKind,
    Escalation,
    EscalationKind,
    PrescriptionCheck,
)
from app.modules.copilot.schemas import (
    ChatLine,
    CopilotStatus,
    EscalationDetail,
    EscalationOut,
    PatientSummaryState,
    PointOut,
    RxCheckIn,
    RxCheckOut,
    RxWarningOut,
    SectionOut,
    SourceRef,
    SummaryOut,
    TextDraftOut,
    VisitDraftOut,
)
from app.modules.identity.models import User, wants
from app.modules.knowledge.retrieval import Scope, public_collections, retrieve
from app.modules.messaging import service as messaging
from app.modules.messaging.models import MessageThread
from app.modules.notifications.service import queue_patient_alert_email
from app.modules.patients.models import Patient
from app.modules.pharmacy.models import Medicine
from app.modules.practitioners.models import Practitioner, VerificationStatus
from app.modules.scheduling.models import Appointment, AppointmentStatus

FEATURE = "copilot"
LABEL = re.compile(r"\s*\[(?:R|S|P)\d+\]")


class CopilotError(AppError):
    status_code = 503
    code = "copilot_unavailable"


def _now() -> datetime:
    return datetime.now(UTC)


# --- Readiness and cost ---------------------------------------------------------------------


async def status_for(session: AsyncSession, patient: Patient | None) -> CopilotStatus:
    s = get_settings()
    if not s.anthropic_api_key:
        return CopilotStatus(
            available=False,
            reason="The copilot isn't set up yet (no Claude API key).",
            code="no_key",
        )
    if await spent_today(session, FEATURE) >= s.copilot_daily_budget_usd:
        return CopilotStatus(
            available=False,
            reason="The copilot has reached today's spending limit. It's back tomorrow.",
            code="limit",
        )
    if patient is not None and not consented(patient):
        return CopilotStatus(
            available=False,
            reason="This patient hasn't allowed AI use of their records.",
            code="no_consent",
        )
    return CopilotStatus(available=True, reason=None, code="ok")


async def _ready(session: AsyncSession, patient: Patient | None) -> CopilotBrain:
    st = await status_for(session, patient)
    if not st.available:
        raise CopilotError(st.reason or "The copilot isn't available.", code=st.code)
    try:
        return get_copilot()
    except CopilotUnavailable as exc:
        raise CopilotError(str(exc), code="no_key") from exc


def _spend(session: AsyncSession, usages: list[Usage]) -> float:
    total = 0.0
    for u in usages:
        total += u.cost_usd
        session.add(
            LlmUsage(
                message_id=None,
                step=u.step,
                model=u.model,
                input_tokens=u.input_tokens + u.cache_write_tokens,
                output_tokens=u.output_tokens,
                cache_read_tokens=u.cache_read_tokens,
                cost_usd=u.cost_usd,
                feature=FEATURE,
            )
        )
    return total


async def _doctor_and_patient(
    session: AsyncSession, user: User, patient_id: uuid.UUID
) -> tuple[Practitioner, Patient]:
    doctor = await doctor_for(session, user)
    return doctor, await _patient_in_care(session, doctor, patient_id)


def _keep(cites: list[str], known: set[str]) -> list[str]:
    return list(dict.fromkeys(c.strip("[] ") for c in cites if c.strip("[] ") in known))


def _norm(s: str) -> str:
    return re.sub(r"\W+", " ", LABEL.sub("", s)).strip().lower()


# --- Patient summary ------------------------------------------------------------------------


def _summary_out(row: CopilotSummary, current_hash: str | None) -> SummaryOut:
    return SummaryOut(
        id=row.id,
        headline=row.headline,
        sections=[SectionOut(**x) for x in row.sections],
        watch_outs=[PointOut(**x) for x in row.watch_outs],
        sources=[SourceRef(**x) for x in row.sources],
        removed=len(row.removed),
        model=row.model,
        created_at=row.created_at,
        created_label=when_label(row.created_at),
        stale=current_hash is not None and current_hash != row.records_hash,
    )


async def _latest_summary(session: AsyncSession, patient_id: uuid.UUID) -> CopilotSummary | None:
    return await session.scalar(
        select(CopilotSummary)
        .where(CopilotSummary.patient_id == patient_id)
        .order_by(CopilotSummary.created_at.desc())
        .limit(1)
    )


async def summary_state(
    session: AsyncSession, user: User, patient_id: uuid.UUID
) -> PatientSummaryState:
    _, patient = await _doctor_and_patient(session, user, patient_id)
    st = await status_for(session, patient)
    latest = await _latest_summary(session, patient.id) if consented(patient) else None
    if latest is None:
        return PatientSummaryState(status=st, summary=None)
    current = rec.fingerprint(await rec.clinical_records(session, patient))
    return PatientSummaryState(status=st, summary=_summary_out(latest, current))


async def make_summary(session: AsyncSession, user: User, patient_id: uuid.UUID) -> SummaryOut:
    doctor, patient = await _doctor_and_patient(session, user, patient_id)
    items = await rec.clinical_records(session, patient)
    h = rec.fingerprint(items)
    latest = await _latest_summary(session, patient.id)
    if latest is not None and latest.records_hash == h and consented(patient):
        return _summary_out(latest, h)  # nothing changed: no new cost
    brain = await _ready(session, patient)

    material = rec.material(items)
    long = len(material) > get_settings().copilot_long_chars
    try:
        draft, usage = await brain.summarize(material, long)
    except CopilotUnavailable as exc:
        raise CopilotError(str(exc)) from exc
    usages = [usage]
    known = {i.label for i in items}

    def clean(points: list[Point]) -> list[Point]:
        out = []
        for p in points:
            cites = _keep(p.cites, known)
            if cites and p.text.strip():
                out.append(Point(text=LABEL.sub("", p.text).strip(), cites=cites))
        return out

    sections = [(s.title, clean(s.points)) for s in draft.sections]
    watch = clean(draft.watch_outs)

    # Check every point against the records, as the patient's assistant does.
    removed: list[str] = []
    every = [p for _, pts in sections for p in pts] + watch
    if every:

        def line(p: Point, flag: bool) -> str:
            cites = "".join(f"[{c}]" for c in p.cites)
            return f"- {'WATCH-OUT: ' if flag else ''}{p.text} {cites}"

        lines = "\n".join(
            [line(p, False) for _, pts in sections for p in pts] + [line(p, True) for p in watch]
        )
        check = (
            "PATIENT'S MESSAGE:\nA doctor asked for a summary of this patient's records.\n\n"
            f"SOURCES:\n(none)\n\n{material}\n\n"
            "NOTE FOR THE CHECK: lines starting WATCH-OUT flag a possible concern for the "
            "doctor, such as a possible duplicate medicine or an overdue follow-up. Judge a "
            "watch-out supported when the facts it rests on are in the records it cites; it "
            "may draw a reasonable clinical inference from them. Every other line must be "
            f"stated by the records it cites.\n\nDRAFT ANSWER:\n{lines}"
        )
        try:
            verdict, vusage = await get_brain().verify(check)
            usages.append(vusage)
            bad = [_norm(s) for s in verdict.unsupported_sentences if _norm(s)]
        except AssistantUnavailable:
            bad = []

        def ok(p: Point) -> bool:
            t = _norm(p.text)
            hit = any(b in t or t in b for b in bad)
            if hit:
                removed.append(p.text)
            return not hit

        sections = [(title, [p for p in pts if ok(p)]) for title, pts in sections]
        watch = [p for p in watch if ok(p)]

    sections = [(t, pts) for t, pts in sections if pts]
    used = {c for _, pts in sections for p in pts for c in p.cites} | {
        c for p in watch for c in p.cites
    }
    cost = _spend(session, usages)
    row = CopilotSummary(
        patient_id=patient.id,
        practitioner_id=doctor.id,
        records_hash=h,
        model=usage.model,
        headline=LABEL.sub("", draft.headline).strip(),
        sections=[{"title": t, "points": [p.model_dump() for p in pts]} for t, pts in sections],
        watch_outs=[p.model_dump() for p in watch],
        sources=[i.out() for i in items if i.label in used],
        removed=removed,
        cost_usd=cost,
    )
    session.add(row)
    record(
        session,
        "copilot.summary",
        actor_user_id=user.id,
        patient_id=patient.id,
        details={"model": usage.model, "removed": len(removed), "cost_usd": round(cost, 5)},
    )
    await session.commit()
    await session.refresh(row)
    return _summary_out(row, h)


# --- Prescription check ---------------------------------------------------------------------


async def _drug_passages(session: AsyncSession, names: list[str]) -> list[rec.Item]:
    """Reference passages for each medicine, from the hospital's medicine documents."""
    cols = await public_collections(session, ["drugs"])
    if not cols:
        return []
    scope = Scope(collection_ids=[c.id for c in cols])
    seen: set[uuid.UUID] = set()
    out: list[rec.Item] = []
    for name in names:
        found = await retrieve(
            session, scope, f"{name} interactions contraindications warnings side effects", k=3
        )
        for c in found.final[:2]:
            if c.chunk.id in seen:
                continue
            seen.add(c.chunk.id)
            title = c.document.title + (
                f" > {c.chunk.heading_path}" if c.chunk.heading_path else ""
            )
            out.append(rec.Item(f"S{len(out) + 1}", title, c.chunk.text))
    return out


async def check_prescription(
    session: AsyncSession, user: User, encounter_id: uuid.UUID, data: RxCheckIn
) -> RxCheckOut:
    enc, doctor = await _own_encounter(session, user, encounter_id, editable=True)
    patient = await session.get(Patient, enc.patient_id)
    assert patient is not None
    brain = await _ready(session, patient)

    lines: list[str] = []
    names: list[str] = []
    stored: list[dict] = []
    for item in data.items:
        med = await session.get(Medicine, item.medicine_id) if item.medicine_id else None
        name = med.name if med else (item.name or "").strip()
        generic = med.generic_name if med else name
        names.append(generic)
        bits = [
            name,
            f"generic {med.generic_name}" if med else None,
            f"class {med.drug_class}" if med and med.drug_class else None,
            f"dose {item.dose}",
            item.frequency,
            f"for {item.duration_days} days" if item.duration_days else "ongoing",
            item.instructions,
        ]
        lines.append("- " + ", ".join(b for b in bits if b))
        stored.append(
            {"name": name, "generic": generic, "dose": item.dose, "frequency": item.frequency}
        )

    items = await rec.clinical_records(session, patient)
    refs = await _drug_passages(session, list(dict.fromkeys(names)))
    material = (
        rec.material(items)
        + "\n\nDRAFT PRESCRIPTION:\n"
        + "\n".join(lines)
        + "\n\nDRUG REFERENCES:\n\n"
        + ("\n\n".join(r.block() for r in refs) or "(none)")
    )
    try:
        draft, usage = await brain.check_prescription(material)
    except CopilotUnavailable as exc:
        raise CopilotError(str(exc)) from exc
    known = {i.label for i in items} | {r.label for r in refs}
    warnings = [
        RxWarningOut(
            severity=w.severity,
            kind=w.kind,
            medicines=w.medicines,
            message=LABEL.sub("", w.message).strip(),
            cites=_keep(w.cites, known),
        )
        for w in draft.warnings
        if w.message.strip()
    ]
    # Serious first.
    warnings.sort(key=lambda w: 0 if w.severity == "serious" else 1)
    used = {c for w in warnings for c in w.cites}
    sources = [x.out() for x in [*items, *refs] if x.label in used]
    _spend(session, [usage])
    check = PrescriptionCheck(
        patient_id=patient.id,
        practitioner_id=doctor.id,
        encounter_id=enc.id,
        items_hash=items_fingerprint(data.items),
        items=stored,
        warnings=[w.model_dump() for w in warnings],
        sources=sources,
        model=usage.model,
    )
    session.add(check)
    record(
        session,
        "copilot.rx_check",
        actor_user_id=user.id,
        patient_id=patient.id,
        subject_id=enc.id,
        details={
            "warnings": len(warnings),
            "serious": sum(w.severity == "serious" for w in warnings),
        },
    )
    await session.commit()
    await session.refresh(check)
    return RxCheckOut(
        id=check.id,
        warnings=warnings,
        sources=[SourceRef(**x) for x in sources],
        serious=any(w.severity == "serious" for w in warnings),
    )


# --- Drafts ---------------------------------------------------------------------------------


async def draft_visit(session: AsyncSession, user: User, encounter_id: uuid.UUID) -> VisitDraftOut:
    enc, doctor = await _own_encounter(session, user, encounter_id)
    patient = await session.get(Patient, enc.patient_id)
    assert patient is not None
    brain = await _ready(session, patient)
    out = await _encounter_out(session, enc)

    visit = [f"Complaint: {out.complaint or out.reason or 'not recorded'}"]
    if out.notes:
        visit.append(f"Doctor's notes: {out.notes}")
    if out.diagnosis:
        visit.append(f"Diagnosis entered: {out.diagnosis}")
    for v in out.vitals:
        bits = [
            f"BP {v.systolic}/{v.diastolic}" if v.systolic and v.diastolic else None,
            f"HR {v.heart_rate}" if v.heart_rate else None,
            f"temp {v.temperature_c:g} °C" if v.temperature_c else None,
            f"SpO2 {v.spo2}%" if v.spo2 else None,
        ]
        if any(bits):
            visit.append("Vitals: " + ", ".join(b for b in bits if b))
    for rx in out.prescriptions:
        for i in rx.items:
            days = f" for {i.duration_days} days" if i.duration_days else ""
            visit.append(f"Prescribed: {i.name}, {i.dose}, {i.frequency}{days}")
    for lab in out.lab_orders:
        if lab.status != "cancelled":
            visit.append(f"Test ordered: {lab.test_name} ({lab.priority})")

    items = await rec.clinical_records(session, patient)
    material = "THIS VISIT:\n" + "\n".join(visit) + "\n\n" + rec.material(items)
    try:
        draft, usage = await brain.draft_visit(material)
    except CopilotUnavailable as exc:
        raise CopilotError(str(exc)) from exc
    _spend(session, [usage])
    row = CopilotDraft(
        practitioner_id=doctor.id,
        kind=DraftKind.VISIT,
        patient_id=patient.id,
        encounter_id=enc.id,
        content=draft.summary,
        fields={"diagnosis": draft.diagnosis, "advice": LABEL.sub("", draft.advice).strip()},
        model=usage.model,
    )
    session.add(row)
    record(
        session,
        "copilot.draft.visit",
        actor_user_id=user.id,
        patient_id=patient.id,
        subject_id=enc.id,
    )
    await session.commit()
    await session.refresh(row)
    return VisitDraftOut(
        id=row.id,
        diagnosis=draft.diagnosis,
        advice=row.fields["advice"],
        summary=LABEL.sub("", draft.summary).strip(),
    )


async def draft_handover(session: AsyncSession, user: User) -> TextDraftOut:
    doctor = await doctor_for(session, user)
    brain = await _ready(session, None)
    day = await doctor_today(session, user)

    # One block per patient, with every visit they have today.
    by_patient: dict[uuid.UUID, list[str]] = {}
    skipped: dict[uuid.UUID, str] = {}  # by patient id: two patients can share a name
    for v in day.visits:
        if v.patient.id in skipped:
            continue
        if v.patient.id not in by_patient:
            patient = await session.get(Patient, v.patient.id)
            if patient is None or not consented(patient):
                skipped[v.patient.id] = v.patient.full_name
                continue
            by_patient[v.patient.id] = [f"PATIENT: {v.patient.full_name}"]
        lines = by_patient[v.patient.id]
        lines.append(f"Visit at {v.time_label}, status {v.phase}")
        if v.reason:
            lines.append(f"Reason for visit: {v.reason}")
        if v.encounter_id:
            enc = await session.get(Encounter, v.encounter_id)
            if enc is not None:
                for label, value in (
                    ("Complaint", enc.complaint),
                    ("Notes", enc.notes),
                    ("Diagnosis", enc.diagnosis),
                    ("Advice", enc.advice),
                ):
                    if value:
                        lines.append(f"{label}: {value}")
    blocks = ["\n".join(lines) for lines in by_patient.values()]

    results = []
    for r in day.results:
        p = await session.get(Patient, r.patient.id)
        if p is not None and consented(p):
            results.append(
                f"- {r.patient.full_name}: {r.test_name} {r.value:g} {r.unit} ({r.flag})"
            )
    alerts = []
    for e in await _escalations(session, doctor, open_only=True):
        p = await session.get(Patient, e.patient_id)
        if p is not None and consented(p):
            alerts.append(f'- {full_name(p)}: {e.kind.replace("_", " ")}: "{e.excerpt}"')

    material = (
        "TODAY'S PATIENTS:\n\n"
        + ("\n\n".join(blocks) or "(none)")
        + "\n\nRESULTS WAITING FOR REVIEW:\n"
        + ("\n".join(results) or "(none)")
        + "\n\nOPEN ALERTS FROM PATIENTS' CHATS:\n"
        + ("\n".join(alerts) or "(none)")
    )
    try:
        draft, usage = await brain.draft_text("handover", material)
    except CopilotUnavailable as exc:
        raise CopilotError(str(exc)) from exc
    text = LABEL.sub("", draft.text).strip()
    if skipped:
        text += "\n\nNot summarised (no AI consent): " + ", ".join(skipped.values()) + "."
    _spend(session, [usage])
    row = CopilotDraft(
        practitioner_id=doctor.id, kind=DraftKind.HANDOVER, content=text, model=usage.model
    )
    session.add(row)
    record(session, "copilot.draft.handover", actor_user_id=user.id)
    await session.commit()
    await session.refresh(row)
    return TextDraftOut(id=row.id, kind="handover", text=text, sources=[])


async def draft_reply(session: AsyncSession, user: User, thread_id: uuid.UUID) -> TextDraftOut:
    doctor = await doctor_for(session, user)
    t = await session.get(MessageThread, thread_id)
    if t is None or t.practitioner_id != doctor.id:
        raise NotFoundError("Conversation not found.")
    patient = await session.get(Patient, t.patient_id)
    assert patient is not None
    brain = await _ready(session, patient)

    msgs = await messaging.messages(session, t, limit=12)
    if not msgs:
        raise AppError("There's no message to reply to yet.", code="empty_thread")
    convo = "\n".join(
        f"{'Patient' if m.sender == 'patient' else 'Doctor'} ({when_label(m.created_at)}): {m.body}"
        for m in msgs
    )
    last_patient = next((m.body for m in reversed(msgs) if m.sender == "patient"), msgs[-1].body)
    items = await rec.clinical_records(session, patient)
    cols = await public_collections(session, ["drugs", "guidelines", "hospital"])
    refs: list[rec.Item] = []
    if cols:
        found = await retrieve(
            session, Scope(collection_ids=[c.id for c in cols]), last_patient, k=4
        )
        for c in found.final[:4]:
            title = c.document.title + (
                f" > {c.chunk.heading_path}" if c.chunk.heading_path else ""
            )
            refs.append(rec.Item(f"S{len(refs) + 1}", title, c.chunk.text))
    material = (
        f"DOCTOR: {doctor.full_name or 'the doctor'}\nPATIENT: {full_name(patient)}\n\n"
        f"CONVERSATION:\n{convo}\n\n{rec.material(items)}\n\nREFERENCES:\n\n"
        + ("\n\n".join(r.block() for r in refs) or "(none)")
    )
    try:
        draft, usage = await brain.draft_text("reply", material)
    except CopilotUnavailable as exc:
        raise CopilotError(str(exc)) from exc
    known = {i.label for i in items} | {r.label for r in refs}
    cites = _keep(draft.cites, known)
    sources = [x.out() for x in [*items, *refs] if x.label in cites]
    text = LABEL.sub("", draft.text).strip()
    _spend(session, [usage])
    row = CopilotDraft(
        practitioner_id=doctor.id,
        kind=DraftKind.REPLY,
        patient_id=patient.id,
        thread_id=t.id,
        content=text,
        sources=sources,
        model=usage.model,
    )
    session.add(row)
    record(
        session,
        "copilot.draft.reply",
        actor_user_id=user.id,
        patient_id=patient.id,
        subject_id=t.id,
    )
    await session.commit()
    await session.refresh(row)
    return TextDraftOut(
        id=row.id, kind="reply", text=text, sources=[SourceRef(**x) for x in sources]
    )


# --- Escalations ----------------------------------------------------------------------------


async def doctor_for_patient(session: AsyncSession, patient_id: uuid.UUID) -> Practitioner | None:
    """The doctor the patient last saw; else the one they've booked next; else the latest."""
    approved = Practitioner.verification_status == VerificationStatus.APPROVED
    last_seen = await session.scalar(
        select(Practitioner)
        .join(Encounter, Encounter.practitioner_id == Practitioner.id)
        .where(
            Encounter.patient_id == patient_id,
            Encounter.status == EncounterStatus.FINISHED,
            approved,
        )
        .order_by(Encounter.finished_at.desc())
        .limit(1)
    )
    if last_seen is not None:
        return last_seen
    booked = await session.scalar(
        select(Practitioner)
        .join(Appointment, Appointment.practitioner_id == Practitioner.id)
        .where(
            Appointment.patient_id == patient_id,
            Appointment.status == AppointmentStatus.BOOKED,
            Appointment.starts_at >= _now(),
            approved,
        )
        .order_by(Appointment.starts_at)
        .limit(1)
    )
    if booked is not None:
        return booked
    return await session.scalar(
        select(Practitioner)
        .join(Appointment, Appointment.practitioner_id == Practitioner.id)
        .where(
            Appointment.patient_id == patient_id, Appointment.status.in_(CARE_STATUSES), approved
        )
        .order_by(Appointment.starts_at.desc())
        .limit(1)
    )


async def escalate(
    session: AsyncSession,
    patient: Patient,
    kind: str,
    *,
    chat_session_id: uuid.UUID | None,
    chat_message_id: uuid.UUID | None,
    excerpt: str,
    detail: str | None = None,
) -> Practitioner | None:
    """Puts a patient's chat in their doctor's queue. Added to the caller's transaction."""
    doctor = await doctor_for_patient(session, patient.id)
    if doctor is None:
        return None
    dup = await session.scalar(
        select(Escalation.id).where(
            Escalation.chat_session_id == chat_session_id,
            Escalation.kind == kind,
            Escalation.status == "open",
        )
    )
    if dup is None or chat_session_id is None:
        if kind in (EscalationKind.EMERGENCY, EscalationKind.ASKED_DOCTOR):
            to = await session.get(User, doctor.user_id)
            if to is not None and to.is_active and wants(to, "email_alerts"):
                queue_patient_alert_email(to.email, kind)
        session.add(
            Escalation(
                patient_id=patient.id,
                practitioner_id=doctor.id,
                kind=kind,
                chat_session_id=chat_session_id,
                chat_message_id=chat_message_id,
                excerpt=excerpt.strip()[:400],
                detail=(detail or "")[:200] or None,
            )
        )
    return doctor


async def _escalations(
    session: AsyncSession, doctor: Practitioner, *, open_only: bool
) -> list[Escalation]:
    q = select(Escalation).where(Escalation.practitioner_id == doctor.id)
    if open_only:
        q = q.where(Escalation.status == "open")
    order = {"emergency": 0, "asked_doctor": 1, "unanswered": 2}
    rows = list((await session.scalars(q.order_by(Escalation.created_at.desc()).limit(100))).all())
    rows.sort(key=lambda e: (e.status != "open", order.get(e.kind, 3)))
    return rows


async def _escalation_out(session: AsyncSession, e: Escalation) -> EscalationOut:
    patient = await session.get(Patient, e.patient_id)
    assert patient is not None
    tid = await session.scalar(
        select(MessageThread.id).where(
            MessageThread.patient_id == e.patient_id,
            MessageThread.practitioner_id == e.practitioner_id,
        )
    )
    return EscalationOut(
        id=e.id,
        kind=e.kind,  # type: ignore[arg-type]
        status=e.status,  # type: ignore[arg-type]
        excerpt=e.excerpt,
        detail=e.detail,
        created_at=e.created_at,
        when_label=when_label(e.created_at),
        patient=patient_brief(patient),
        thread_id=tid,
    )


async def list_escalations(
    session: AsyncSession, user: User, *, open_only: bool = True
) -> list[EscalationOut]:
    doctor = await doctor_for(session, user)
    return [
        await _escalation_out(session, e)
        for e in await _escalations(session, doctor, open_only=open_only)
    ]


async def _own_escalation(
    session: AsyncSession, user: User, escalation_id: uuid.UUID
) -> Escalation:
    doctor = await doctor_for(session, user)
    e = await session.get(Escalation, escalation_id)
    if e is None or e.practitioner_id != doctor.id:
        raise NotFoundError("Alert not found.")
    return e


async def escalation_detail(
    session: AsyncSession, user: User, escalation_id: uuid.UUID
) -> EscalationDetail:
    e = await _own_escalation(session, user, escalation_id)
    patient = await session.get(Patient, e.patient_id)
    assert patient is not None
    lines: list[ChatLine] = []
    hidden = not consented(patient) or e.chat_session_id is None
    if not hidden:
        # The conversation in order (a patient's message before the reply to it when the
        # times tie), up to the escalated message and the assistant's answer to it.
        rows = list(
            (
                await session.scalars(
                    select(ChatMessage)
                    .where(ChatMessage.session_id == e.chat_session_id)
                    .order_by(
                        ChatMessage.created_at,
                        case((ChatMessage.role == "user", 0), else_=1),
                    )
                    .limit(200)
                )
            ).all()
        )
        at = next((i for i, m in enumerate(rows) if m.id == e.chat_message_id), len(rows) - 1)
        end = at + 1
        if end < len(rows) and rows[end].role == "assistant":
            end += 1
        for m in rows[max(0, end - 10) : end]:
            text = m.content
            if m.kind == "emergency":
                em = (m.meta or {}).get("emergency") or {}
                text = em.get("title", text)
            shared = len((m.meta or {}).get("attachments") or [])
            if shared:
                text += f" (sent {shared} photo{'s' if shared > 1 else ''})"
            lines.append(
                ChatLine(
                    role=m.role,  # type: ignore[arg-type]
                    kind=m.kind,
                    text=LABEL.sub("", text),
                    when_label=time_label(m.created_at),
                )
            )
    record(
        session,
        "copilot.escalation.view",
        actor_user_id=user.id,
        patient_id=e.patient_id,
        subject_id=e.id,
    )
    await session.commit()
    return EscalationDetail(
        escalation=await _escalation_out(session, e), transcript=lines, transcript_hidden=hidden
    )


async def handle_escalation(
    session: AsyncSession, user: User, escalation_id: uuid.UUID
) -> EscalationOut:
    e = await _own_escalation(session, user, escalation_id)
    if e.status != "handled":
        e.status = "handled"
        e.handled_at = _now()
        e.handled_by = user.id
        record(
            session,
            "copilot.escalation.handled",
            actor_user_id=user.id,
            patient_id=e.patient_id,
            subject_id=e.id,
        )
        await session.commit()
    return await _escalation_out(session, e)
