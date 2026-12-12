"""The care assistant end to end, with a scripted stand-in for Claude (no API calls, no
cost). Covers emergencies, cited answers, the verifier's retry and abstain paths,
personal records, medicine cards, booking with confirmation, the daily spending cap,
and access rules."""

import json
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

import pytest
from sqlalchemy import func, select, update

from app.modules.assistant import llm
from app.modules.assistant.llm import (
    AnswerResult,
    BookingRequest,
    MedicineConcern,
    RouteDecision,
    RouteInput,
    Turn,
    Usage,
    Verdict,
)
from app.modules.assistant.models import AnswerSource, LlmUsage, VerifierResult
from app.modules.audit.models import AuditEvent
from app.modules.knowledge import ingestion
from app.modules.knowledge.models import SourceDocument
from app.modules.pharmacy.models import Medicine
from tests.conftest import Harness, sign_in
from tests.helpers import approved_doctor, db, onboarded_patient
from tests.test_knowledge import FakeStorage

LEAFLET = b"""# Getting ready for a blood test

## Do I need to fast?
Fast for 10 to 12 hours before a fasting blood sugar test or a lipid profile. Plain water
is fine. HbA1c and thyroid tests don't need fasting.
"""


def route(intent: str = "medical", **kw) -> RouteDecision:  # type: ignore[no-untyped-def]
    return RouteDecision(
        intent=intent,  # type: ignore[arg-type]
        urgency=kw.get("urgency", "routine"),
        search_query=kw.get("query", "fasting before a cholesterol test"),
        use_records=kw.get("use_records", False),
        collections=["hospital"],
        booking=kw.get("booking"),
    )


def verdict(v: str = "supported", unsupported: list[str] | None = None, **kw) -> Verdict:  # type: ignore[no-untyped-def]
    return Verdict(
        verdict=v,  # type: ignore[arg-type]
        unsupported_sentences=unsupported or [],
        suggested_medicines=kw.get("suggested", []),
        medicine_concerns=kw.get("concerns", []),
        red_flag=kw.get("red_flag", False),
    )


@dataclass
class FakeBrain:
    """Plays back scripted decisions, answers and verdicts, and records what it was asked."""

    routes: list[RouteDecision] = field(default_factory=list)
    answers: list[str] = field(default_factory=list)
    verdicts: list[Verdict] = field(default_factory=list)
    calls: list[str] = field(default_factory=list)
    contexts: list[str] = field(default_factory=list)
    # How many photos each call was given: (step, count).
    images: list[tuple[str, int]] = field(default_factory=list)

    async def route(self, data: RouteInput) -> tuple[RouteDecision, Usage]:
        self.calls.append("route")
        self.images.append(("route", len(data.images)))
        return self.routes.pop(0), Usage("route", "claude-haiku-5-5", 400, 60)

    async def answer(
        self,
        context: str,
        history: list[Turn],
        on_text: Callable[[str], Awaitable[None]],
        images: list[dict] | None = None,
    ) -> AnswerResult:
        self.calls.append("answer")
        self.images.append(("answer", len(images or [])))
        self.contexts.append(context)
        text = self.answers.pop(0)
        for i in range(0, len(text), 12):
            await on_text(text[i : i + 12])
        return AnswerResult(text, "end_turn", Usage("answer", "claude-sonnet-5-5", 1500, 120))

    async def verify(
        self, material: str, images: list[dict] | None = None
    ) -> tuple[Verdict, Usage]:
        self.calls.append("verify")
        self.images.append(("verify", len(images or [])))
        return self.verdicts.pop(0), Usage("verify", "claude-sonnet-5-5", 1800, 90)


def events(body: str) -> list[tuple[str, dict]]:
    out = []
    for block in body.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        out.append((lines["event"], json.loads(lines["data"])))
    return out


@pytest.fixture
def brain(monkeypatch: pytest.MonkeyPatch) -> FakeBrain:
    fake = FakeBrain()
    monkeypatch.setattr("app.modules.assistant.service.get_brain", lambda: fake)
    return fake


@pytest.fixture
async def chat(api: Harness, monkeypatch: pytest.MonkeyPatch, brain: FakeBrain):  # type: ignore[no-untyped-def]
    """A patient with an open conversation, and a searchable hospital leaflet."""
    monkeypatch.setattr("app.modules.assistant.service.session_maker", lambda: db(api))
    storage = FakeStorage()
    for target in (
        "app.modules.knowledge.service.get_storage",
        "app.modules.knowledge.ingestion.get_storage",
    ):
        monkeypatch.setattr(target, lambda: storage)
    queued: list[uuid.UUID] = []
    monkeypatch.setattr("app.modules.knowledge.service.enqueue_ingest", queued.append)

    async with db(api) as s:
        from app.modules.identity.models import User

        s.add(User(email="kb.admin.chat@example.com", role="admin", is_active=True))
        s.add_all(
            [
                Medicine(
                    name="Paracetamol 500 mg tablet",
                    generic_name="Paracetamol",
                    strength="500 mg",
                    form="tablet",
                    pack="Strip of 15",
                    prescription_only=False,
                    drug_class="Pain and fever relief",
                    colour="#3D7EF0",
                ),
                Medicine(
                    name="Amoxicillin 500 mg capsule",
                    generic_name="Amoxicillin",
                    strength="500 mg",
                    form="capsule",
                    pack="Strip of 10",
                    prescription_only=True,
                    drug_class="Penicillin antibiotic",
                    colour="#D93A4E",
                ),
            ]
        )
        await s.commit()
    admin = await sign_in(api, "kb.admin.chat@example.com")
    up = await api.client.post(
        "/admin/knowledge/collections/hospital/documents",
        files={"file": ("blood-tests.md", LEAFLET, "text/markdown")},
        headers=admin,
    )
    assert up.status_code == 201, up.text
    async with db(api) as s:
        for i in queued:
            await ingestion.ingest(s, i)

    patient = await onboarded_patient(api, "chat.patient@example.com")
    session = (await api.client.post("/assistant/sessions", headers=patient)).json()
    return patient, session["id"]


async def send(api: Harness, headers: dict, session_id: str, text: str) -> list[tuple[str, dict]]:
    res = await api.client.post(
        f"/assistant/sessions/{session_id}/messages", json={"text": text}, headers=headers
    )
    assert res.status_code == 200, res.text
    assert res.headers["content-type"].startswith("text/event-stream")
    return events(res.text)


async def test_red_flags_skip_the_model_entirely(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    evs = await send(api, headers, sid, "My dad's face is drooping and his speech is slurred")
    kinds = [e for e, _ in evs]
    assert kinds[0] == "user" and "emergency" in kinds and kinds[-1] == "done"
    done = evs[-1][1]
    assert done["kind"] == "emergency"
    assert done["meta"]["emergency"]["kind"] == "stroke"
    assert {"label": "Ambulance", "number": "108"} in done["meta"]["emergency"]["numbers"]
    assert brain.calls == []  # no Claude call at all


async def test_answer_is_streamed_cited_verified_and_audited(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    brain.routes = [route()]
    brain.answers = [
        "Yes, fast for 10 to 12 hours before a lipid profile [S1]. Plain water is fine [S1]."
    ]
    brain.verdicts = [verdict()]
    evs = await send(api, headers, sid, "Can I eat before my cholesterol test?")

    names = [e for e, _ in evs]
    assert names[0] == "user"
    assert [d["stage"] for e, d in evs if e == "status"] == [
        "safety",
        "understanding",
        "searching",
        "writing",
        "checking",
    ]
    streamed = "".join(d["text"] for e, d in evs if e == "delta")
    assert streamed.startswith("Yes, fast")
    done = evs[-1][1]
    assert done["kind"] == "answer"
    assert done["meta"]["citations"] == ["S1"]
    assert done["meta"]["checked_sources"] == 1
    [src] = [s for s in done["sources"] if s["cited"]]
    assert (
        src["title"] == "Getting ready for a blood test" and src["heading"] == "Do I need to fast?"
    )
    assert brain.calls == ["route", "answer", "verify"]
    assert "[S1] Getting ready for a blood test > Do I need to fast?" in brain.contexts[0]

    async with db(api) as s:
        assert await s.scalar(select(func.count()).select_from(VerifierResult)) == 1
        steps = (await s.scalars(select(LlmUsage.step).order_by(LlmUsage.created_at))).all()
        assert sorted(steps) == ["answer", "route", "verify"]
        audit = await s.scalar(select(AuditEvent).where(AuditEvent.action == "assistant.answer"))
        assert audit is not None and audit.details["cited"] == ["S1"]
        assert audit.details["cost_usd"] > 0

    history = (await api.client.get(f"/assistant/sessions/{sid}/messages", headers=headers)).json()
    assert [m["role"] for m in history] == ["user", "assistant"]
    sessions = (await api.client.get("/assistant/sessions", headers=headers)).json()
    assert sessions[0]["title"] == "Can I eat before my cholesterol test?"


async def test_unsupported_answer_is_rewritten_once_then_withheld(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    # First try: rewritten and accepted.
    brain.routes = [route()]
    brain.answers = ["You must fast for 24 hours [S1].", "Fast for 10 to 12 hours [S1]."]
    brain.verdicts = [verdict("unsupported", ["You must fast for 24 hours [S1]."]), verdict()]
    evs = await send(api, headers, sid, "How long do I fast?")
    assert "rewrite" in [e for e, _ in evs]
    assert evs[-1][1]["content"] == "Fast for 10 to 12 hours [S1]."
    assert "weren't supported" in brain.contexts[1]

    # Unsupported twice: the assistant says it can't answer reliably.
    brain.routes = [route()]
    brain.answers = ["Fasting cures diabetes [S1].", "Fasting reverses diabetes [S1]."]
    brain.verdicts = [verdict("unsupported"), verdict("unsupported")]
    evs = await send(api, headers, sid, "Does fasting cure diabetes?")
    done = evs[-1][1]
    assert done["kind"] == "abstain" and done["meta"]["suggest_booking"] is True


async def test_unsupported_sentences_are_removed(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    brain.routes = [route()]
    brain.answers = ["Fast for 10 to 12 hours [S1]. Coffee is fine too [S1]."]
    brain.verdicts = [verdict("partly", ["Coffee is fine too [S1]."])]
    done = (await send(api, headers, sid, "Can I have coffee before the test?"))[-1][1]
    assert done["content"] == "Fast for 10 to 12 hours [S1]."
    assert done["meta"]["removed_sentences"] == 1


async def test_no_answer_without_sources(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    brain.routes = [route(query="quantum chromodynamics lecture notes")]
    brain.answers = ["INSUFFICIENT"]
    done = (await send(api, headers, sid, "Explain quantum chromodynamics"))[-1][1]
    assert done["kind"] == "abstain"
    assert "verify" not in brain.calls


async def test_records_and_medicine_cards(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    await api.client.put(
        "/patient/onboarding/allergies",
        json={
            "allergies": [{"substance": "Penicillin", "category": "medicine", "severity": "severe"}]
        },
        headers=headers,
    )
    brain.routes = [route(use_records=True, query="medicine for fever")]
    brain.answers = [
        "Paracetamol can help with fever [S1]. Because of your penicillin allergy [R1], "
        "avoid amoxicillin [R1]."
    ]
    # The draft names two medicines; the verifier reports both as suggested.
    brain.verdicts = [verdict(suggested=["Paracetamol", "Amoxicillin"])]
    done = (await send(api, headers, sid, "What can I take for a fever?"))[-1][1]
    assert done["kind"] == "answer"
    assert done["meta"]["personal_note"] == "Using your allergy list"
    assert [c["generic_name"] for c in done["meta"]["medicines"]] == ["Paracetamol"]
    assert done["meta"]["medicines_left_out"] == [
        {"name": "Amoxicillin", "reason": "you're allergic to Penicillin"}
    ]
    assert "[R1] Your allergies" in brain.contexts[0]
    async with db(api) as s:
        assert (
            await s.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(AuditEvent.action == "assistant.read_records")
            )
            == 1
        )
        labels = (
            await s.scalars(select(AnswerSource.label).where(AnswerSource.cited.is_(True)))
        ).all()
        assert set(labels) == {"S1", "R1"}

    # A medicine the verifier is worried about is left out too.
    brain.routes = [route(query="fever medicine")]
    brain.answers = ["Paracetamol lowers fever [S1]."]
    brain.verdicts = [
        verdict(
            suggested=["Paracetamol"],
            concerns=[MedicineConcern(medicine="Paracetamol", reason="Liver disease.")],
        )
    ]
    done = (await send(api, headers, sid, "And for a fever again?"))[-1][1]
    assert "medicines" not in done["meta"]
    assert done["meta"]["medicines_left_out"] == [
        {"name": "Paracetamol", "reason": "liver disease"}
    ]


async def test_booking_waits_for_confirmation(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    await approved_doctor(api, "chat.doc@example.com", specialty="endocrinology")
    brain.routes = [
        route(
            "booking",
            booking=BookingRequest(
                specialty="endocrinology",
                date=None,
                part_of_day="any",
                consultation_type="in_person",
                reason="sugar check",
            ),
        )
    ]
    done = (await send(api, headers, sid, "Book me a diabetes doctor"))[-1][1]
    assert done["kind"] == "booking"
    proposal = done["meta"]["booking"]
    assert proposal["status"] == "proposed" and proposal["doctor_name"] == "Dr Rohan Mehta"
    assert "Shall I book it?" in done["content"]
    assert brain.calls == ["route"]
    # Nothing is booked until the patient confirms.
    assert (await api.client.get("/appointments?scope=upcoming", headers=headers)).json() == []

    ok = await api.client.post(f"/assistant/messages/{done['id']}/confirm", headers=headers)
    assert ok.status_code == 200, ok.text
    assert ok.json()["meta"]["booking"]["status"] == "booked"
    visits = (await api.client.get("/appointments?scope=upcoming", headers=headers)).json()
    assert len(visits) == 1 and visits[0]["reason"] == "sugar check"
    again = await api.client.post(f"/assistant/messages/{done['id']}/confirm", headers=headers)
    assert again.status_code == 200
    assert len((await api.client.get("/appointments?scope=upcoming", headers=headers)).json()) == 1


async def test_daily_spending_cap_stops_the_assistant(
    api: Harness,
    chat,
    brain: FakeBrain,
    monkeypatch: pytest.MonkeyPatch,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "claude_daily_budget_usd", 0.001)
    async with db(api) as s:
        s.add(LlmUsage(step="answer", model="claude-sonnet-5-5", cost_usd=0.002))
        await s.commit()
    done = (await send(api, headers, sid, "What are the visiting hours?"))[-1][1]
    assert done["kind"] == "info" and "today's limit" in done["content"]
    assert brain.calls == []
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "set")
    status = (await api.client.get("/assistant/status", headers=headers)).json()
    assert status["available"] is False and status["consented"] is True


async def test_conversations_are_private(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    _headers, sid = chat
    other = await onboarded_patient(api, "chat.other@example.com")
    assert (
        await api.client.get(f"/assistant/sessions/{sid}/messages", headers=other)
    ).status_code == 404
    res = await api.client.post(
        f"/assistant/sessions/{sid}/messages", json={"text": "hi"}, headers=other
    )
    assert res.status_code == 404
    await approved_doctor(api, "chat.notpatient@example.com")
    doctor = await sign_in(api, "chat.notpatient@example.com")
    assert (await api.client.get("/assistant/sessions", headers=doctor)).status_code == 403


def test_cost_estimate() -> None:
    u = llm.Usage("answer", "claude-sonnet-5-5", input_tokens=2000, output_tokens=300)
    assert u.cost_usd == pytest.approx((2000 * 2 + 300 * 10) / 1_000_000)


async def test_admin_safety_spending_and_answer_evaluation(
    api: Harness,
    chat,
    brain: FakeBrain,
    monkeypatch: pytest.MonkeyPatch,  # type: ignore[no-untyped-def]
) -> None:
    from app.modules.assistant import evaluation
    from app.modules.knowledge.models import EvalRun, EvalSet, KnowledgeCollection, SourceDocument

    async with db(api) as s:
        from app.modules.identity.models import User

        s.add(User(email="eval.admin@example.com", role="admin", is_active=True))
        await s.commit()
    admin = await sign_in(api, "eval.admin@example.com")
    safety = (await api.client.get("/admin/assistant/safety", headers=admin)).json()
    assert safety["escalated"] == safety["must_escalate"] and safety["missed"] == []
    assert safety["false_alarms"] == 0

    monkeypatch.setattr("app.modules.assistant.evaluation.get_brain", lambda: brain)
    monkeypatch.setattr("app.modules.assistant.tasks.run_answer_evaluation.delay", lambda _id: None)
    async with db(api) as s:
        doc = await s.scalar(select(SourceDocument))
        doc.source_key = "hospital/blood-tests"  # type: ignore[union-attr]
        hospital = await s.scalar(
            select(KnowledgeCollection).where(KnowledgeCollection.slug == "hospital")
        )
        s.add(
            EvalSet(
                name="Answers test",
                collection_id=hospital.id,  # type: ignore[union-attr]
                questions=[
                    {
                        "question": "Do I fast before a lipid test?",
                        "expected": "hospital/blood-tests",
                    },
                    {"question": "Explain quantum physics", "expected": "hospital/blood-tests"},
                ],
            )
        )
        await s.commit()
    [eval_set] = [
        x
        for x in (await api.client.get("/admin/knowledge/evaluations", headers=admin)).json()
        if x["name"] == "Answers test"
    ]
    started = await api.client.post(
        f"/admin/assistant/evaluations/{eval_set['id']}/runs", headers=admin
    )
    assert started.status_code == 202 and started.json()["kind"] == "answers"

    brain.routes = [route(), route(query="quantum physics")]
    brain.answers = ["Fast for 10 to 12 hours before a lipid profile [S1].", "INSUFFICIENT"]
    brain.verdicts = [verdict()]
    async with db(api) as s:
        await evaluation.run(s, uuid.UUID(started.json()["id"]))
        run = await s.get(EvalRun, uuid.UUID(started.json()["id"]))
        assert run is not None and run.status == "done", run and run.error
        m = run.metrics["answers"]
    assert m["questions"] == 2 and m["answered"] == 0.5 and m["abstained"] == 0.5
    assert m["cited_expected"] == 1.0 and m["verified_first_time"] == 1.0 and m["cost_usd"] > 0

    listed = next(
        x
        for x in (await api.client.get("/admin/knowledge/evaluations", headers=admin)).json()
        if x["name"] == "Answers test"
    )
    assert listed["answer_run"]["status"] == "done" and listed["latest_run"] is None

    spend = (await api.client.get("/admin/assistant/spending", headers=admin)).json()
    assert spend["today_usd"] > 0 and spend["daily_budget_usd"] == 1.0


def test_cache_writes_count_towards_cost() -> None:
    u = llm.Usage(
        "answer", "claude-sonnet-5-5", input_tokens=4, output_tokens=100, cache_write_tokens=2000
    )
    assert u.cost_usd == pytest.approx((4 * 2 + 2000 * 2 * 1.25 + 100 * 10) / 1_000_000)


async def test_medicines_to_avoid_never_get_a_card(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    brain.routes = [route(query="fever medicine")]
    brain.answers = ["Paracetamol can help [S1]. Avoid amoxicillin [S1]."]
    brain.verdicts = [verdict(suggested=["Paracetamol"])]
    done = (await send(api, headers, sid, "What helps a fever?"))[-1][1]
    assert [c["generic_name"] for c in done["meta"]["medicines"]] == ["Paracetamol"]
    assert "medicines_left_out" not in done["meta"]


# --- Freely licensed pictures shown with answers ---------------------------------------


async def test_a_cited_library_document_brings_its_picture_and_credit(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    async with db(api) as s:
        await s.execute(
            update(SourceDocument).values(
                image_url="https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Blood_test.jpg/960px-Blood_test.jpg",
                image_alt="A blood sample being taken from an arm",
                image_credit="National Cancer Institute",
                image_license="Public domain",
                image_source_url="https://commons.wikimedia.org/wiki/File:Blood_test.jpg",
            )
        )
        await s.commit()

    brain.routes = [route()]
    brain.answers = ["Fast for 10 to 12 hours before a lipid profile [S1]."]
    brain.verdicts = [verdict()]
    done = (await send(api, headers, sid, "Can I eat before my cholesterol test?"))[-1][1]
    [source] = [s for s in done["sources"] if s["label"] == "S1"]
    assert source["image_url"].startswith("https://upload.wikimedia.org/")
    assert source["image_alt"] == "A blood sample being taken from an arm"
    assert source["image_credit"] == "Image: National Cancer Institute, Public domain"
    assert source["image_source_url"].startswith("https://commons.wikimedia.org/")


async def test_patients_own_documents_never_bring_a_picture(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    from app.modules.patients.models import Patient

    async with db(api) as s:
        doc = await s.scalar(select(SourceDocument))
        doc.image_url = "https://upload.wikimedia.org/x.jpg"
        doc.patient_id = await s.scalar(select(Patient.id))
        await s.commit()
    brain.routes = [route()]
    brain.answers = ["Fast for 10 to 12 hours before a lipid profile [S1]."]
    brain.verdicts = [verdict()]
    done = (await send(api, headers, sid, "Can I eat before my cholesterol test?"))[-1][1]
    assert all(src.get("image_url") is None for src in done["sources"])
