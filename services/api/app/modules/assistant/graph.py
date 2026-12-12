"""The care assistant as a LangGraph graph.

    guard ─┬─ emergency                       (red-flag rules, no model involved)
           └─ route ─┬─ emergency             (Haiku thinks it's an emergency)
                     ├─ info                  (greetings, out of scope)
                     ├─ booking               (propose one free time; nothing booked yet)
                     └─ gather ─ answer ─┬─ abstain        (sources don't cover it)
                                         └─ verify ─┬─ finish   (supported / partly)
                                                    ├─ answer   (unsupported: one retry)
                                                    ├─ abstain  (still unsupported)
                                                    └─ emergency

Rules it keeps:
- Agents act as the user: search and booking go through the same services, with the
  same access checks, as the app's own screens.
- No citation, no claim: every factual sentence must cite a source the verifier agrees
  with; unsupported sentences are removed, or the answer is withheld.
- Abstain rather than guess.
- Emergencies bypass the model.
- Actions wait for confirmation: a booking is only proposed here.
"""

import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from agents.guard import GENERIC, RedFlag, check, hindi_match
from app.core.config import get_settings
from app.core.timefmt import friendly_when, today
from app.modules.assistant import booking
from app.modules.assistant import language as lang_text
from app.modules.assistant.context import Record, consented, patient_records, personal_note
from app.modules.assistant.llm import (
    AnswerResult,
    BookingRequest,
    Brain,
    RouteInput,
    Turn,
    Usage,
    Verdict,
)
from app.modules.assistant.medicines import cards_for
from app.modules.assistant.models import MessageKind
from app.modules.assistant.photos import Photo
from app.modules.identity.models import User
from app.modules.knowledge.retrieval import retrieve
from app.modules.knowledge.service import scope_for
from app.modules.patients.models import Patient
from app.modules.scheduling.service import next_for_patient

INSUFFICIENT = "INSUFFICIENT"
CITATION = re.compile(r"\[(S|R|P)(\d+)\]")
EMERGENCY_NUMBERS = [
    {"label": "Ambulance", "number": "108"},
    {"label": "Emergency", "number": "112"},
]
MENTAL_HEALTH = {"label": "Tele-MANAS", "number": "14416"}


@dataclass
class Source:
    label: str
    kind: Literal["passage", "record", "photo"]
    title: str
    text: str
    heading: str | None = None
    collection: str | None = None
    chunk_id: str | None = None
    document_id: str | None = None
    score: float | None = None
    record_kind: str | None = None


@dataclass
class Ctx:
    db: AsyncSession
    user: User
    patient: Patient | None
    brain: Brain
    message: str
    history: list[Turn]
    emit: Callable[[dict], Awaitable[None]]
    # The answer language. Fixed up front when speech recognition or the script says;
    # otherwise the router decides.
    language: str = "en"
    language_known: bool = False
    # Photos attached to the message (labelled P1, P2, ...).
    photos: list[Photo] = field(default_factory=list)
    usages: list[Usage] = field(default_factory=list)
    verdicts: list[tuple[Verdict, Usage]] = field(default_factory=list)
    sources: list[Source] = field(default_factory=list)
    records_skipped: bool = False
    flag: RedFlag | None = None
    route_intent: str | None = None
    search_query: str | None = None
    draft: AnswerResult | None = None
    attempts: int = 0
    feedback: list[str] = field(default_factory=list)
    # The reply: kind, text, and everything the app shows with it.
    kind: str = MessageKind.INFO
    content: str = ""
    meta: dict = field(default_factory=dict)


class State(TypedDict, total=False):
    next: str


# --- Nodes ---------------------------------------------------------------------------------


def build(ctx: Ctx):  # type: ignore[no-untyped-def]
    async def guard(_: State) -> State:
        await ctx.emit({"type": "status", "stage": "safety"})
        ctx.flag = check(ctx.message)
        if ctx.flag is None:
            # Other languages: the rules also read an English translation.
            english = await lang_text.to_english(ctx.message)
            if english:
                ctx.meta["english"] = english
                ctx.flag = check(english)
        if ctx.flag is not None and not ctx.language_known and hindi_match(ctx.message):
            ctx.language = "hi"
        return {"next": "emergency" if ctx.flag else "route"}

    async def route(_: State) -> State:
        await ctx.emit({"type": "status", "stage": "understanding"})
        decision, usage = await ctx.brain.route(
            RouteInput(
                message=ctx.message,
                history=ctx.history,
                today=f"{today():%A %Y-%m-%d}",
                specialties=await booking.bookable_specialties(ctx.db),
                images=[p.block() for p in ctx.photos],
            )
        )
        ctx.usages.append(usage)
        ctx.route_intent = decision.intent
        if not ctx.language_known:
            ctx.language = lang_text.normalise(decision.language)
        ctx.search_query = decision.search_query or ctx.message
        ctx.meta["route"] = decision.model_dump()
        if decision.urgency == "emergency":
            ctx.flag = check(ctx.search_query) or GENERIC
            return {"next": "emergency"}
        if decision.wants_doctor and decision.intent != "booking":
            ctx.route_intent = "doctor"
            return {"next": "info"}
        if decision.intent in ("greeting", "thanks", "other"):
            return {"next": "info"}
        if decision.intent == "booking":
            return {"next": "booking"}
        return {"next": "gather"}

    async def emergency(_: State) -> State:
        flag = ctx.flag or GENERIC
        title, steps = await lang_text.emergency(flag, ctx.language)
        ctx.kind = MessageKind.EMERGENCY
        ctx.content = title
        numbers = list(EMERGENCY_NUMBERS)
        if flag.kind == "self_harm":
            numbers.append(MENTAL_HEALTH)
        ctx.meta["emergency"] = {
            "kind": flag.kind,
            "title": title,
            "steps": steps,
            "numbers": numbers,
        }
        await ctx.emit({"type": "emergency", **ctx.meta["emergency"]})
        return {}

    async def info(_: State) -> State:
        ctx.kind = MessageKind.INFO
        if ctx.route_intent == "doctor":
            # The patient wants a person: their doctor hears about it (an escalation is
            # added when the reply is saved) and they can message them directly.
            from app.modules.copilot.service import doctor_for_patient

            doctor = await doctor_for_patient(ctx.db, ctx.patient.id) if ctx.patient else None
            if doctor is not None:
                name = doctor.full_name or "your doctor"
                ctx.content = await lang_text.text("asked_doctor", ctx.language, doctor=name)
                ctx.meta["message_doctor"] = {"practitioner_id": str(doctor.id), "name": name}
            else:
                ctx.content = await lang_text.text("no_doctor", ctx.language)
                ctx.meta["open_booking"] = True
            return {}
        if ctx.route_intent == "thanks":
            ctx.content = await lang_text.text("thanks", ctx.language)
            nxt = await next_for_patient(ctx.db, ctx.patient.id) if ctx.patient else None
            if nxt is not None:
                ctx.content += " " + await lang_text.text(
                    "next_visit",
                    ctx.language,
                    doctor=nxt.doctor.full_name,
                    when=friendly_when(nxt.starts_at),
                )
            return {}
        key = "greeting" if ctx.route_intent == "greeting" else "out_of_scope"
        ctx.content = await lang_text.text(key, ctx.language)
        return {}

    async def book(_: State) -> State:
        await ctx.emit({"type": "status", "stage": "booking"})
        request = ctx.meta["route"].get("booking") or {
            "specialty": None,
            "date": None,
            "part_of_day": "any",
            "consultation_type": "any",
            "reason": None,
        }
        req = BookingRequest(**request)
        if req.options:
            choices, why_not = await booking.options(ctx.db, req)
            if len(choices) > 1:
                ctx.kind = MessageKind.BOOKING
                one_doctor = len({c.doctor_id for c in choices}) == 1
                key = "booking_times" if one_doctor else "booking_options"
                ctx.content = await lang_text.text(key, ctx.language, doctor=choices[0].doctor_name)
                ctx.meta["booking_options"] = [c.as_meta() for c in choices]
                return {}
            proposal = choices[0] if choices else None
        else:
            proposal, why_not = await booking.propose(ctx.db, req)
        if proposal is None and (req.specialty or req.doctor_name):
            # Nobody of that kind (or by that name) is free: offer whoever is, rather than
            # leaving the patient at a dead end.
            wider = req.model_copy(update={"specialty": None, "doctor_name": None, "options": True})
            choices, _ = await booking.options(ctx.db, wider)
            if choices:
                ctx.kind = MessageKind.BOOKING
                ctx.content = await lang_text.text(
                    "booking_fallback", ctx.language, reason=why_not or ""
                )
                ctx.meta["booking_options"] = [c.as_meta() for c in choices]
                return {}
        if proposal is None:
            ctx.kind = MessageKind.INFO
            ctx.content = await lang_text.text("no_times", ctx.language, reason=why_not or "")
            ctx.meta["open_booking"] = True
            return {}
        ctx.kind = MessageKind.BOOKING
        ctx.content = await booking.proposal_text(proposal, ctx.language)
        ctx.meta["booking"] = proposal.as_meta()
        return {}

    async def gather(_: State) -> State:
        await ctx.emit({"type": "status", "stage": "searching"})
        route = ctx.meta.get("route") or {}
        use_records = route.get("use_records") or ctx.route_intent == "records"

        async def records() -> list[Record]:
            if ctx.patient is None or not use_records:
                return []
            if not consented(ctx.patient):
                ctx.records_skipped = True
                return []
            return await patient_records(ctx.db, ctx.patient)

        async def passages():  # type: ignore[no-untyped-def]
            chosen = route.get("collections") or ["hospital", "drugs", "guidelines"]
            slugs = [*chosen, "patient_docs"]
            scope, _ = await scope_for(ctx.db, ctx.user, slugs)
            return await retrieve(ctx.db, scope, ctx.search_query or ctx.message, k=6)

        # Both reads share the request's database session, so they run one after the other.
        recs = await records()
        found = await passages()
        s = get_settings()
        hits = found.final
        if found.reranked is not None:
            hits = [h for h in hits if (h.rerank_score or 0) >= s.min_source_score][:5]
        else:
            hits = hits[:4]
        for i, h in enumerate(hits, start=1):
            ctx.sources.append(
                Source(
                    label=f"S{i}",
                    kind="passage",
                    title=h.document.title,
                    heading=h.chunk.heading_path,
                    collection=h.collection_slug,
                    text=h.chunk.text,
                    chunk_id=str(h.chunk.id),
                    document_id=str(h.document.id),
                    score=h.rerank_score if h.rerank_score is not None else h.fused_score,
                )
            )
        for i, r in enumerate(recs, start=1):
            ctx.sources.append(
                Source(label=f"R{i}", kind="record", title=r.title, text=r.text, record_kind=r.kind)
            )
        for p in ctx.photos:
            ctx.sources.append(
                Source(
                    label=p.label,
                    kind="photo",
                    title=f"Your photo {p.label[1:]}" if len(ctx.photos) > 1 else "Your photo",
                    text="A photo you attached to your question.",
                )
            )
        await ctx.emit({"type": "sources", "count": len(ctx.sources)})
        return {"next": "answer" if ctx.sources else "abstain"}

    async def answer(_: State) -> State:
        await ctx.emit({"type": "status", "stage": "writing"})
        if ctx.attempts:
            await ctx.emit({"type": "rewrite"})
        ctx.attempts += 1

        async def on_text(t: str) -> None:
            await ctx.emit({"type": "delta", "text": t})

        extra = {"images": [p.block() for p in ctx.photos]} if ctx.photos else {}
        result = await ctx.brain.answer(_answer_context(ctx), ctx.history, on_text, **extra)
        ctx.usages.append(result.usage)
        ctx.draft = result
        text = result.text.strip()
        if (
            result.stop_reason == "refusal"
            or text.startswith(INSUFFICIENT)
            or not CITATION.search(text)
        ):
            return {"next": "abstain"}
        return {"next": "verify"}

    async def verify(_: State) -> State:
        await ctx.emit({"type": "status", "stage": "checking"})
        assert ctx.draft is not None
        extra = {"images": [p.block() for p in ctx.photos]} if ctx.photos else {}
        verdict, usage = await ctx.brain.verify(_verify_material(ctx), **extra)
        ctx.usages.append(usage)
        ctx.verdicts.append((verdict, usage))
        if verdict.red_flag:
            ctx.flag = check(ctx.message) or GENERIC
            return {"next": "emergency"}
        if verdict.verdict == "unsupported":
            if ctx.attempts < 2:
                ctx.feedback = verdict.unsupported_sentences
                return {"next": "answer"}
            return {"next": "abstain"}
        return {"next": "finish"}

    async def finish(_: State) -> State:
        assert ctx.draft is not None
        verdict = ctx.verdicts[-1][0]
        text = ctx.draft.text.strip()
        removed = 0
        for sentence in verdict.unsupported_sentences:
            if sentence and sentence in text:
                text = text.replace(sentence, "").strip()
                removed += 1
        text = re.sub(r"[ \t]{2,}", " ", re.sub(r"\n{3,}", "\n\n", text)).strip()
        if not CITATION.search(text):
            return {"next": "abstain"}
        cited = list(dict.fromkeys(f"{k}{n}" for k, n in CITATION.findall(text)))
        known = {s.label for s in ctx.sources}
        cited = [c for c in cited if c in known]
        ctx.kind = MessageKind.ANSWER
        ctx.content = text
        ctx.meta["citations"] = cited
        ctx.meta["checked_sources"] = len([s for s in ctx.sources if s.label in cited])
        ctx.meta["removed_sentences"] = removed
        record_kinds = [
            s.record_kind
            for s in ctx.sources
            if s.kind == "record" and s.label in cited and s.record_kind
        ]
        note = personal_note(record_kinds)
        if note:
            ctx.meta["personal_note"] = note
        if ctx.records_skipped:
            ctx.meta["records_note"] = await lang_text.text("records_note", ctx.language)
        cards = await cards_for(
            ctx.db, verdict.suggested_medicines, ctx.patient, verdict.medicine_concerns
        )
        if cards.cards:
            ctx.meta["medicines"] = cards.cards
        if cards.left_out:
            ctx.meta["medicines_left_out"] = cards.left_out
        return {}

    async def abstain(_: State) -> State:
        if ctx.attempts:
            await ctx.emit({"type": "rewrite"})
        ctx.kind = MessageKind.ABSTAIN
        ctx.content = await lang_text.text("abstain", ctx.language)
        ctx.meta["suggest_booking"] = True
        if ctx.records_skipped:
            ctx.meta["records_note"] = await lang_text.text("records_note", ctx.language)
        return {}

    g = StateGraph(State)
    for name, fn in [
        ("guard", guard),
        ("route", route),
        ("emergency", emergency),
        ("info", info),
        ("booking", book),
        ("gather", gather),
        ("answer", answer),
        ("verify", verify),
        ("finish", finish),
        ("abstain", abstain),
    ]:
        g.add_node(name, fn)

    def pick(state: State) -> str:
        return state.get("next", END)

    g.add_edge(START, "guard")
    g.add_conditional_edges("guard", pick, ["emergency", "route"])
    g.add_conditional_edges("route", pick, ["emergency", "info", "booking", "gather"])
    g.add_conditional_edges("gather", pick, ["answer", "abstain"])
    g.add_conditional_edges("answer", pick, ["verify", "abstain"])
    g.add_conditional_edges("verify", pick, ["finish", "answer", "abstain", "emergency"])

    def after_finish(state: State) -> str:
        return "abstain" if state.get("next") == "abstain" else END

    g.add_conditional_edges("finish", after_finish, ["abstain", END])
    for terminal in ("emergency", "info", "booking", "abstain"):
        g.add_edge(terminal, END)
    return g.compile()


async def run(ctx: Ctx) -> Ctx:
    graph = build(ctx)
    await graph.ainvoke({}, {"recursion_limit": 25})
    return ctx


# --- Prompt material -----------------------------------------------------------------------


def _sources_block(ctx: Ctx) -> str:
    passages = [s for s in ctx.sources if s.kind == "passage"]
    records = [s for s in ctx.sources if s.kind == "record"]
    parts = ["SOURCES:"]
    parts += [
        f"[{s.label}] {s.title}{f' > {s.heading}' if s.heading else ''}\n{s.text}" for s in passages
    ] or ["(none)"]
    parts.append("\nPATIENT RECORDS:")
    parts += [f"[{s.label}] {s.title}\n{s.text}" for s in records] or ["(none)"]
    photos = [s for s in ctx.sources if s.kind == "photo"]
    if photos:
        parts.append("\nPHOTOS (shown above, in this order):")
        parts += [f"[{s.label}] {s.title}" for s in photos]
    return "\n\n".join(parts)


def _answer_context(ctx: Ctx) -> str:
    text = f"{_sources_block(ctx)}\n\nPATIENT'S MESSAGE:\n{ctx.message}"
    if ctx.language != "en":
        text += (
            f"\n\nWrite your answer in {lang_text.NAMES[ctx.language]}, in its own script. "
            "Keep medicine names, numbers and the [S1] / [R1] labels exactly as they are."
        )
    if ctx.feedback:
        lines = "\n".join(f"- {s}" for s in ctx.feedback)
        text += (
            "\n\nA checker found these sentences in your previous answer weren't supported by "
            f"the sources:\n{lines}\nAnswer again using only what the sources and records say, "
            f"or reply {INSUFFICIENT}."
        )
    return text


def _verify_material(ctx: Ctx) -> str:
    assert ctx.draft is not None
    p = ctx.patient
    if p is not None:
        allergies = ", ".join(a.substance for a in p.allergies) or (
            "none known" if p.no_known_allergies else "not recorded"
        )
        meds = ", ".join(m.name for m in p.medicines) or "none recorded"
        conditions = (
            ", ".join(c.name for c in p.conditions if c.status == "current") or "none recorded"
        )
    else:
        allergies = meds = conditions = "unknown"
    return (
        f"PATIENT'S MESSAGE:\n{ctx.message}\n\n{_sources_block(ctx)}\n\n"
        f"PATIENT: allergies: {allergies}; medicines: {meds}; conditions: {conditions}\n\n"
        f"DRAFT ANSWER:\n{ctx.draft.text}"
    )
