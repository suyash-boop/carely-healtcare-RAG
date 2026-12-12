"""Phase 8: the doctor copilot (summaries, prescription checks, drafts), messages between
patients and doctors, and escalations from patients' chats. Claude is faked."""

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Literal

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.modules.assistant.llm import Usage, Verdict
from app.modules.clinical.models import Prescription
from app.modules.copilot.llm import (
    Point,
    RxCheckDraft,
    RxWarning,
    Section,
    SummaryDraft,
    TextDraft,
    VisitDraft,
)
from app.modules.copilot.models import CopilotDraft, Escalation
from app.modules.identity.models import User
from app.modules.patients.models import Patient
from app.modules.pharmacy.models import Medicine
from app.modules.scheduling.models import Appointment
from tests.conftest import Harness, sign_in
from tests.helpers import approved_doctor, db, onboarded_patient
from tests.test_assistant import FakeBrain, route, send, verdict

pytest_plugins = ["tests.test_assistant"]


@dataclass
class FakeCopilot:
    summaries: list[SummaryDraft] = field(default_factory=list)
    checks: list[RxCheckDraft] = field(default_factory=list)
    visits: list[VisitDraft] = field(default_factory=list)
    texts: list[TextDraft] = field(default_factory=list)
    calls: list[str] = field(default_factory=list)
    materials: list[str] = field(default_factory=list)

    def _u(self, step: str, model: str = "claude-sonnet-5-5") -> Usage:
        return Usage(step, model, 3000, 400)

    async def summarize(self, material: str, long: bool) -> tuple[SummaryDraft, Usage]:
        self.calls.append(f"summary:{'long' if long else 'short'}")
        self.materials.append(material)
        return self.summaries.pop(0), self._u("summary")

    async def check_prescription(self, material: str) -> tuple[RxCheckDraft, Usage]:
        self.calls.append("rx_check")
        self.materials.append(material)
        return self.checks.pop(0), self._u("rx_check")

    async def draft_visit(self, material: str) -> tuple[VisitDraft, Usage]:
        self.calls.append("visit")
        self.materials.append(material)
        return self.visits.pop(0), self._u("visit_draft")

    async def draft_text(
        self, kind: Literal["handover", "reply"], material: str
    ) -> tuple[TextDraft, Usage]:
        self.calls.append(kind)
        self.materials.append(material)
        return self.texts.pop(0), self._u(kind)


@dataclass
class FakeChecker:
    verdicts: list[Verdict] = field(default_factory=list)

    async def verify(self, material: str) -> tuple[Verdict, Usage]:
        return self.verdicts.pop(0), Usage("verify", "claude-sonnet-5-5", 2000, 80)


@pytest.fixture
def copilot(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    fake, checker = FakeCopilot(), FakeChecker()
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "set")
    monkeypatch.setattr("app.modules.copilot.service.get_copilot", lambda: fake)
    monkeypatch.setattr("app.modules.copilot.service.get_brain", lambda: checker)
    return SimpleNamespace(brain=fake, checker=checker)


async def _patient_id(h: Harness, email: str) -> str:
    async with db(h) as s:
        user = await s.scalar(select(User).where(User.email == email))
        assert user is not None
        p = await s.scalar(select(Patient).where(Patient.user_id == user.id))
        assert p is not None
        return str(p.id)


async def _book(h: Harness, patient_id: str, doctor_id: str, when: datetime) -> str:
    async with db(h) as s:
        a = Appointment(
            patient_id=patient_id,
            practitioner_id=doctor_id,
            starts_at=when,
            ends_at=when + timedelta(minutes=30),
            status="booked",
            consultation_type="in_person",
            reason="Sugar has been high",
        )
        s.add(a)
        await s.commit()
        return str(a.id)


@pytest.fixture
async def care(api: Harness) -> SimpleNamespace:
    """A patient booked with a doctor today, with the visit started."""
    patient = await onboarded_patient(api, "asha.copilot@example.com")
    pid = await _patient_id(api, "asha.copilot@example.com")
    did = await approved_doctor(api, "rohan.copilot@example.com")
    doctor = await sign_in(api, "rohan.copilot@example.com")
    appt = await _book(api, pid, did, datetime.now(UTC).replace(microsecond=0))
    enc = (await api.client.post(f"/doctor/appointments/{appt}/start", headers=doctor)).json()
    async with db(api) as s:
        amox = Medicine(
            name="Amoxicillin 500 mg capsule",
            generic_name="Amoxicillin",
            strength="500 mg",
            form="capsule",
            pack="Strip of 10",
            prescription_only=True,
            drug_class="Penicillin antibiotic",
            colour="#D93A4E",
        )
        s.add(amox)
        await s.commit()
        amox_id = str(amox.id)
    return SimpleNamespace(
        patient=patient, patient_id=pid, doctor=doctor, doctor_id=did, enc=enc["id"], amox=amox_id
    )


def _summary(*points: tuple[str, list[str]], watch: list[Point] | None = None) -> SummaryDraft:
    return SummaryDraft(
        headline="54-year-old woman with no known allergies",
        sections=[Section(title="Allergies", points=[Point(text=t, cites=c) for t, c in points])],
        watch_outs=watch or [],
    )


async def test_summary_is_cited_checked_and_reused(
    api: Harness, care: SimpleNamespace, copilot: SimpleNamespace
) -> None:
    c, v = api.client, care
    empty = (await c.get(f"/copilot/patients/{v.patient_id}/summary", headers=v.doctor)).json()
    assert empty["summary"] is None and empty["status"]["available"] is True

    copilot.brain.summaries = [
        _summary(
            ("No known drug allergies [R2].", ["R2"]),
            ("Allergic to sulfa drugs.", ["R2"]),  # the checker will reject this one
            ("Takes warfarin.", ["R99"]),  # cites nothing real: dropped before the check
        )
    ]
    copilot.checker.verdicts = [verdict("partly", ["Allergic to sulfa drugs. [R2]"])]
    made = await c.post(f"/copilot/patients/{v.patient_id}/summary", headers=v.doctor)
    assert made.status_code == 200, made.text
    s = made.json()
    assert [p["text"] for sec in s["sections"] for p in sec["points"]] == [
        "No known drug allergies."
    ]
    assert s["removed"] == 1
    assert [x["label"] for x in s["sources"]] == ["R2"]
    assert "Asha" not in copilot.brain.materials[0]  # records only, no name needed
    assert "[R2] Allergies" in copilot.brain.materials[0]

    # Nothing changed: the same summary comes back without another call.
    again = (await c.post(f"/copilot/patients/{v.patient_id}/summary", headers=v.doctor)).json()
    assert again["id"] == s["id"] and copilot.brain.calls == ["summary:short"]

    # New vitals make it out of date.
    await c.post(f"/doctor/encounters/{v.enc}/vitals", json={"heart_rate": 88}, headers=v.doctor)
    state = (await c.get(f"/copilot/patients/{v.patient_id}/summary", headers=v.doctor)).json()
    assert state["summary"]["stale"] is True

    # Another doctor can't see this patient's summary.
    await approved_doctor(api, "other.copilot@example.com", name="Dr Other")
    other = await sign_in(api, "other.copilot@example.com")
    assert (
        await c.get(f"/copilot/patients/{v.patient_id}/summary", headers=other)
    ).status_code == 404


async def test_copilot_follows_the_patients_consent_and_its_budget(
    api: Harness, care: SimpleNamespace, copilot: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    c, v = api.client, care
    await c.put(
        "/patient/onboarding/consent",
        json={"ai_records": False, "privacy": True, "terms": True},
        headers=v.patient,
    )
    state = (await c.get(f"/copilot/patients/{v.patient_id}/summary", headers=v.doctor)).json()
    assert state["status"]["code"] == "no_consent"
    blocked = await c.post(f"/copilot/patients/{v.patient_id}/summary", headers=v.doctor)
    assert blocked.status_code == 503 and blocked.json()["error"]["code"] == "no_consent"
    assert copilot.brain.calls == []

    await c.put(
        "/patient/onboarding/consent",
        json={"ai_records": True, "privacy": True, "terms": True},
        headers=v.patient,
    )
    monkeypatch.setattr(get_settings(), "copilot_daily_budget_usd", 0.0)
    capped = await c.post(f"/copilot/patients/{v.patient_id}/summary", headers=v.doctor)
    assert capped.status_code == 503 and capped.json()["error"]["code"] == "limit"


async def test_prescription_check_must_be_reviewed_before_signing(
    api: Harness, care: SimpleNamespace, copilot: SimpleNamespace
) -> None:
    c, v = api.client, care
    items = [
        {
            "medicine_id": v.amox,
            "dose": "1 capsule",
            "frequency": "Three times a day",
            "duration_days": 5,
        }
    ]
    copilot.brain.checks = [
        RxCheckDraft(
            warnings=[
                RxWarning(
                    severity="serious",
                    kind="allergy",
                    medicines=["Amoxicillin"],
                    message="Penicillin allergy recorded [R2].",
                    cites=["R2", "S7"],
                )
            ]
        )
    ]
    checked = await c.post(
        f"/copilot/encounters/{v.enc}/prescription-check", json={"items": items}, headers=v.doctor
    )
    assert checked.status_code == 200, checked.text
    check = checked.json()
    assert check["serious"] is True
    [w] = check["warnings"]
    assert w["message"] == "Penicillin allergy recorded." and w["cites"] == ["R2"]
    assert "Amoxicillin" in copilot.brain.materials[0]
    assert "class Penicillin antibiotic" in copilot.brain.materials[0]

    unreviewed = await c.post(
        f"/doctor/encounters/{v.enc}/prescriptions",
        json={"items": items, "check_id": check["id"]},
        headers=v.doctor,
    )
    assert unreviewed.status_code == 409
    assert unreviewed.json()["error"]["code"] == "warnings_unacknowledged"

    changed = [{**items[0], "duration_days": 7}]
    outdated = await c.post(
        f"/doctor/encounters/{v.enc}/prescriptions",
        json={"items": changed, "check_id": check["id"], "acknowledged": True},
        headers=v.doctor,
    )
    assert outdated.status_code == 409 and outdated.json()["error"]["code"] == "check_outdated"

    signed = await c.post(
        f"/doctor/encounters/{v.enc}/prescriptions",
        json={"items": items, "check_id": check["id"], "acknowledged": True},
        headers=v.doctor,
    )
    assert signed.status_code == 201, signed.text
    async with db(api) as s:
        rx = await s.scalar(select(Prescription))
        assert rx is not None
        assert str(rx.check_id) == check["id"] and rx.warnings_acknowledged is True


async def test_visit_draft_and_handover(
    api: Harness, care: SimpleNamespace, copilot: SimpleNamespace
) -> None:
    c, v = api.client, care
    await c.patch(
        f"/doctor/encounters/{v.enc}",
        json={"notes": "Fasting sugar 160 at home. Feet normal."},
        headers=v.doctor,
    )
    copilot.brain.visits = [
        VisitDraft(
            diagnosis="Type 2 diabetes, above target",
            advice="Take your new medicine after breakfast [R1].",
            summary="PC: high home sugars. Plan: review in 4 weeks.",
        )
    ]
    d = await c.post(f"/copilot/encounters/{v.enc}/visit-draft", headers=v.doctor)
    assert d.status_code == 200, d.text
    assert d.json()["advice"] == "Take your new medicine after breakfast."
    assert "Fasting sugar 160" in copilot.brain.materials[-1]

    # A second patient today who hasn't allowed AI use is left out of the handover.
    other = await onboarded_patient(api, "ravi.copilot@example.com")
    await c.put(
        "/patient/onboarding/consent",
        json={"ai_records": False, "privacy": True, "terms": True},
        headers=other,
    )
    oid = await _patient_id(api, "ravi.copilot@example.com")
    # Another visit today that doesn't overlap the first (which starts now): early this
    # morning, or later on if "now" is that early. Always the same hospital day.
    from app.core.timefmt import hospital_tz

    now = datetime.now(UTC).replace(microsecond=0)
    morning = datetime.now(hospital_tz()).replace(hour=0, minute=5, second=0, microsecond=0)
    second = morning if morning + timedelta(minutes=30) <= now else now + timedelta(minutes=40)
    await _book(api, oid, v.doctor_id, second.astimezone(UTC))
    copilot.brain.texts = [TextDraft(text="Asha Rao: review sugars [R1].", cites=["R1"])]
    h = await c.post("/copilot/handover", headers=v.doctor)
    assert h.status_code == 200, h.text
    text = h.json()["text"]
    assert text.startswith("Asha Rao: review sugars.")
    assert "Not summarised (no AI consent)" in text and "Asha Rao" in copilot.brain.materials[-1]
    assert "Fasting sugar 160" in copilot.brain.materials[-1]
    assert copilot.brain.materials[-1].count("PATIENT:") == 1  # only the consenting patient
    async with db(api) as s:
        kinds = sorted((await s.scalars(select(CopilotDraft.kind))).all())
    assert kinds == ["handover", "visit_summary"]


async def test_patient_and_doctor_message_each_other(
    api: Harness, care: SimpleNamespace, copilot: SimpleNamespace
) -> None:
    c, v = api.client, care
    [doc] = (await c.get("/messages/contacts", headers=v.patient)).json()
    assert doc["name"] == "Dr Rohan Mehta" and doc["thread_id"] is None
    t = (
        await c.post("/messages/threads", json={"practitioner_id": doc["id"]}, headers=v.patient)
    ).json()
    sent = await c.post(
        f"/messages/threads/{t['id']}/messages",
        json={"body": "My sugar was 180 this morning. Should I worry?"},
        headers=v.patient,
    )
    assert sent.status_code == 200 and sent.json()["mine"] is True

    assert (await c.get("/messages/unread", headers=v.doctor)).json() == {"threads": 1}
    inbox = (await c.get("/copilot/inbox", headers=v.doctor)).json()
    assert inbox["unread_threads"] == 1
    [thread] = (await c.get("/messages/threads", headers=v.doctor)).json()
    assert thread["other_name"] == "Asha Rao" and thread["unread"] is True
    opened = (await c.get(f"/messages/threads/{t['id']}", headers=v.doctor)).json()
    assert [m["body"] for m in opened["messages"]] == [
        "My sugar was 180 this morning. Should I worry?"
    ]
    assert (await c.get("/messages/unread", headers=v.doctor)).json() == {"threads": 0}

    copilot.brain.texts = [
        TextDraft(
            text="A reading of 180 is above target [R1]. Let's review it.", cites=["R1", "S9"]
        )
    ]
    draft = await c.post(f"/copilot/threads/{t['id']}/reply-draft", headers=v.doctor)
    assert draft.status_code == 200, draft.text
    assert draft.json()["text"] == "A reading of 180 is above target. Let's review it."
    assert [x["label"] for x in draft.json()["sources"]] == ["R1"]
    assert "My sugar was 180" in copilot.brain.materials[-1]
    reply = await c.post(
        f"/messages/threads/{t['id']}/messages",
        json={"body": "That's above target. Let's review it.", "draft_id": draft.json()["id"]},
        headers=v.doctor,
    )
    assert reply.status_code == 200
    [mine] = (await c.get("/messages/threads", headers=v.patient)).json()
    assert mine["unread"] is True and mine["last_sender"] == "doctor"

    # Outsiders can't read it, and a patient can't message a doctor they haven't booked.
    await approved_doctor(api, "stranger.copilot@example.com", name="Dr Stranger")
    stranger = await sign_in(api, "stranger.copilot@example.com")
    assert (await c.get(f"/messages/threads/{t['id']}", headers=stranger)).status_code == 404
    async with db(api) as s:
        sid = await s.scalar(select(User.id).where(User.email == "stranger.copilot@example.com"))
        from app.modules.practitioners.models import Practitioner

        stranger_doc = await s.scalar(select(Practitioner.id).where(Practitioner.user_id == sid))
    refused = await c.post(
        "/messages/threads", json={"practitioner_id": str(stranger_doc)}, headers=v.patient
    )
    assert refused.status_code == 403


@pytest.fixture
async def chat_in_care(api: Harness, chat):  # type: ignore[no-untyped-def]
    """The assistant tests' patient, booked with a doctor tomorrow."""
    headers, sid = chat
    pid = await _patient_id(api, "chat.patient@example.com")
    did = await approved_doctor(api, "rohan.escalations@example.com")
    doctor = await sign_in(api, "rohan.escalations@example.com")
    await _book(api, pid, did, datetime.now(UTC) + timedelta(days=1))
    return SimpleNamespace(patient=headers, sid=sid, doctor=doctor)


async def test_patient_chats_reach_the_doctors_queue(
    api: Harness, chat_in_care: SimpleNamespace, brain: FakeBrain
) -> None:
    c, v = api.client, chat_in_care
    # An emergency: no model call, and the doctor is alerted.
    await send(api, v.patient, v.sid, "I have crushing chest pain going into my left arm")

    # Asking for a person.
    asks = route("other")
    asks.wants_doctor = True
    brain.routes = [asks]
    done = (await send(api, v.patient, v.sid, "Can I talk to my doctor please?"))[-1][1]
    assert done["kind"] == "info" and "Dr Rohan Mehta" in done["content"]
    assert done["meta"]["message_doctor"]["name"] == "Dr Rohan Mehta"

    # A question the assistant can't answer reliably.
    brain.routes = [route(query="tingling feet at night")]
    brain.answers = ["INSUFFICIENT"]
    await send(api, v.patient, v.sid, "Why do my feet tingle at night?")

    inbox = (await c.get("/copilot/inbox", headers=v.doctor)).json()
    kinds = [e["kind"] for e in inbox["escalations"]]
    assert kinds == ["emergency", "asked_doctor", "unanswered"]
    emergency = inbox["escalations"][0]
    assert emergency["excerpt"].startswith("I have crushing chest pain")
    assert emergency["detail"]

    detail = (await c.get(f"/copilot/escalations/{emergency['id']}", headers=v.doctor)).json()
    assert detail["transcript_hidden"] is False
    roles = [(x["role"], x["kind"]) for x in detail["transcript"]]
    assert roles[-2:] == [("user", "text"), ("assistant", "emergency")]

    handled = await c.post(f"/copilot/escalations/{emergency['id']}/handle", headers=v.doctor)
    assert handled.json()["status"] == "handled"
    left = (await c.get("/copilot/inbox", headers=v.doctor)).json()["escalations"]
    assert [e["kind"] for e in left] == ["asked_doctor", "unanswered"]


async def test_no_doctor_means_no_escalation(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    asks = route("other")
    asks.wants_doctor = True
    brain.routes = [asks]
    done = (await send(api, headers, sid, "I want to speak to a real doctor"))[-1][1]
    assert done["content"].startswith("You don't have a doctor")
    assert done["meta"]["open_booking"] is True
    async with db(api) as s:
        assert (await s.scalars(select(Escalation))).all() == []


async def test_emergencies_are_caught_even_over_the_daily_limit(
    api: Harness,
    chat,
    brain: FakeBrain,
    monkeypatch: pytest.MonkeyPatch,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    monkeypatch.setattr(get_settings(), "claude_daily_budget_usd", 0.0)
    done = (await send(api, headers, sid, "My dad's face is drooping and his speech is slurred"))[
        -1
    ][1]
    assert done["kind"] == "emergency"
    other = (await send(api, headers, sid, "What are the visiting hours?"))[-1][1]
    assert other["kind"] == "info" and "today's limit" in other["content"]
    assert brain.calls == []
