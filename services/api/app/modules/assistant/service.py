"""Chat sessions and turns. A turn streams as server-sent events while the graph works,
then everything about it is saved: the reply, its sources, the verifier's verdicts, token
usage and an audit entry."""

import asyncio
import json
import logging
import time
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from datetime import time as dtime

import anthropic
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import rls
from app.core.config import get_settings
from app.core.db import get_session_factory
from app.core.errors import ConflictError, NotFoundError
from app.modules.assistant import graph, photos
from app.modules.assistant import language as lang_text
from app.modules.assistant.context import consented
from app.modules.assistant.llm import AssistantUnavailable, Brain, Turn, get_brain
from app.modules.assistant.models import (
    AnswerSource,
    ChatAttachment,
    ChatMessage,
    ChatSession,
    Feedback,
    LlmUsage,
    MessageKind,
    VerifierResult,
)
from app.modules.assistant.schemas import (
    AssistantStatus,
    AttachmentOut,
    ChatMessageOut,
    ChatSessionOut,
    SourceOut,
)
from app.modules.audit.service import record
from app.modules.identity.models import Role, User
from app.modules.knowledge import service as knowledge_service
from app.modules.knowledge.models import SourceDocument
from app.modules.patients.models import Patient
from app.modules.scheduling.schemas import BookIn

logger = logging.getLogger(__name__)

HISTORY_TURNS = 6


def session_maker():  # type: ignore[no-untyped-def]
    """A fresh database session for a streaming turn (the request's own session may close
    before the stream finishes). Tests replace this."""
    return get_session_factory()()


def _now() -> datetime:
    return datetime.now(UTC)


async def _patient(db: AsyncSession, user: User) -> Patient | None:
    return await db.scalar(select(Patient).where(Patient.user_id == user.id))


async def spent_today(db: AsyncSession, feature: str | None = "assistant") -> float:
    """Estimated Claude spending since midnight UTC: one feature's, or all (None)."""
    start = datetime.combine(_now().date(), dtime.min, tzinfo=UTC)
    q = select(func.coalesce(func.sum(LlmUsage.cost_usd), 0.0)).where(LlmUsage.created_at >= start)
    if feature is not None:
        q = q.where(LlmUsage.feature == feature)
    return float(await db.scalar(q) or 0.0)


async def status(db: AsyncSession, user: User) -> AssistantStatus:
    patient = await _patient(db, user)
    reason = None
    if not get_settings().anthropic_api_key:
        reason = "The care assistant isn't set up yet."
    elif await spent_today(db) >= get_settings().claude_daily_budget_usd:
        reason = "The care assistant has reached today's limit. It will be back tomorrow."
    from app.modules.voice import sarvam

    voice = sarvam.configured() and await sarvam.used_inr() < get_settings().sarvam_credit_limit_inr
    return AssistantStatus(
        available=reason is None,
        reason=reason,
        consented=bool(patient and consented(patient)),
        voice=voice,
    )


# --- Sessions and messages ----------------------------------------------------------------


def _session_out(s: ChatSession) -> ChatSessionOut:
    return ChatSessionOut(
        id=s.id, title=s.title, created_at=s.created_at, last_message_at=s.last_message_at
    )


async def list_sessions(db: AsyncSession, user: User) -> list[ChatSessionOut]:
    rows = (
        await db.scalars(
            select(ChatSession)
            .where(ChatSession.user_id == user.id, ChatSession.last_message_at.is_not(None))
            .order_by(ChatSession.last_message_at.desc())
            .limit(50)
        )
    ).all()
    return [_session_out(s) for s in rows]


async def create_session(db: AsyncSession, user: User) -> ChatSessionOut:
    patient = await _patient(db, user)
    if patient is None and user.role == Role.PATIENT:
        raise ConflictError(
            "Finish setting up your profile to use the assistant.", code="onboarding_incomplete"
        )
    s = ChatSession(user_id=user.id, patient_id=patient.id if patient else None)
    db.add(s)
    await db.commit()
    await db.refresh(s)
    return _session_out(s)


async def _own_session(db: AsyncSession, user: User, session_id: uuid.UUID) -> ChatSession:
    s = await db.get(ChatSession, session_id)
    if s is None or s.user_id != user.id:
        raise NotFoundError("Conversation not found.")
    return s


def _source_picture(s: AnswerSource, owner: uuid.UUID | None, pictures: dict) -> dict:
    """A patient's attached photo (a short-lived link), or a library document's picture."""
    if s.kind == "photo" and s.document_id and owner:
        return {"image_url": photos.link(s.document_id, owner)}
    doc = pictures.get(s.document_id) if s.kind == "passage" else None
    if doc is None:
        return {}
    return {
        "image_url": doc.image_url,
        "image_alt": doc.image_alt,
        "image_credit": knowledge_service.image_credit(doc),
        "image_source_url": doc.image_source_url,
    }


async def _message_out(db: AsyncSession, m: ChatMessage) -> ChatMessageOut:
    sources = (
        await db.scalars(
            select(AnswerSource)
            .where(AnswerSource.message_id == m.id)
            .order_by(AnswerSource.created_at)
        )
    ).all()
    fb = await db.scalar(select(Feedback).where(Feedback.message_id == m.id))
    owner = await db.scalar(select(ChatSession.user_id).where(ChatSession.id == m.session_id))
    # Library documents with a picture, for the passages that came from them.
    passage_docs = {s.document_id for s in sources if s.kind == "passage" and s.document_id}
    pictures = (
        {
            d.id: d
            for d in (
                await db.scalars(
                    select(SourceDocument).where(
                        SourceDocument.id.in_(passage_docs),
                        SourceDocument.image_url.is_not(None),
                        SourceDocument.patient_id.is_(None),
                    )
                )
            ).all()
        }
        if passage_docs
        else {}
    )
    attachments = (
        await db.scalars(
            select(ChatAttachment)
            .where(ChatAttachment.message_id == m.id)
            .order_by(ChatAttachment.created_at)
        )
    ).all()
    return ChatMessageOut(
        id=m.id,
        role=m.role,
        kind=m.kind,
        content=m.content,
        meta=m.meta,
        created_at=m.created_at,
        sources=[
            SourceOut(
                label=s.label,
                kind=s.kind,
                title=s.title,
                heading=s.heading,
                collection=s.collection,
                text=s.text,
                cited=s.cited,
                **_source_picture(s, owner, pictures),
            )
            for s in sorted(
                sources,
                key=lambda x: ({"passage": 0, "record": 1}.get(x.kind, 2), int(x.label[1:])),
            )
        ],
        helpful=fb.helpful if fb else None,
        attachments=[
            AttachmentOut(id=a.id, url=photos.link(a.id, owner), content_type=a.content_type)
            for a in attachments
            if owner
        ],
    )


async def messages(db: AsyncSession, user: User, session_id: uuid.UUID) -> list[ChatMessageOut]:
    s = await _own_session(db, user, session_id)
    rows = (
        await db.scalars(
            select(ChatMessage)
            .where(ChatMessage.session_id == s.id)
            .order_by(ChatMessage.created_at)
        )
    ).all()
    return [await _message_out(db, m) for m in rows]


async def _history(db: AsyncSession, session_id: uuid.UUID) -> list[Turn]:
    rows = (
        await db.scalars(
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.created_at.desc())
            .limit(HISTORY_TURNS * 2)
        )
    ).all()
    turns: list[Turn] = []
    for m in reversed(rows):
        if m.role == "user":
            turns.append(Turn("user", m.content))
        elif m.kind in (MessageKind.ANSWER, MessageKind.INFO, MessageKind.BOOKING):
            turns.append(Turn("assistant", m.content))
    # Claude expects the conversation to start with the patient.
    while turns and turns[0].role != "user":
        turns.pop(0)
    return turns


# --- A turn -------------------------------------------------------------------------------


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


async def stream_turn(
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    text: str,
    language: str | None = None,
    voice: bool = False,
    attachment_ids: list[uuid.UUID] | None = None,
) -> AsyncIterator[str]:
    async with session_maker() as db:
        user = await db.get(User, user_id)
        if user is None:
            return
        await rls.act_as(db, user)
        chat = await _own_session(db, user, session_id)
        chat_id = chat.id
        patient = await _patient(db, user)
        history = await _history(db, chat.id)
        text = text.strip()
        if not text and attachment_ids:
            lang = language or (patient.preferred_language if patient else "en")
            text = await lang_text.text("photo_question", lang if lang == "hi" else "en")

        # The answer language: what speech recognition heard, else what the script shows;
        # otherwise the router decides from the words.
        known = (
            lang_text.normalise(language)
            if language
            else lang_text.script_language(text, patient.preferred_language if patient else None)
        )
        user_msg = ChatMessage(
            created_at=_now(),
            session_id=chat.id,
            role="user",
            kind=MessageKind.TEXT,
            content=text,
            meta={"voice": voice, **({"language": known} if known else {})},
        )
        db.add(user_msg)
        if not chat.title:
            chat.title = text[:80]
        chat.last_message_at = _now()
        await db.flush()
        attached = await photos.claim(db, user, attachment_ids or [], user_msg.id)
        if attached:
            user_msg.meta = {**user_msg.meta, "attachments": [str(a.id) for a in attached]}
        await db.commit()
        await db.refresh(user_msg)
        user_msg_id = user_msg.id
        pictures = await photos.load(attached)
        yield _sse("user", (await _message_out(db, user_msg)).model_dump(mode="json"))

        queue: asyncio.Queue[dict | None] = asyncio.Queue()

        async def emit(event: dict) -> None:
            await queue.put(event)

        started = time.perf_counter()
        ctx: graph.Ctx | None = None
        failure: str | None = None
        try:
            if await spent_today(db) >= get_settings().claude_daily_budget_usd:
                # Over the cap, the emergency rules still run: only model calls stop.
                brain: Brain = _Closed(
                    "I've reached today's limit for answering questions. Please try again "
                    "tomorrow, or book a visit if you need a doctor."
                )
            else:
                try:
                    brain = get_brain()
                except AssistantUnavailable as exc:
                    brain = _Closed(str(exc))
            ctx = graph.Ctx(
                db=db,
                user=user,
                patient=patient,
                brain=brain,
                message=text,
                history=history,
                emit=emit,
                language=known or "en",
                language_known=known is not None,
                photos=pictures,
            )

            async def work() -> None:
                try:
                    await graph.run(ctx)  # type: ignore[arg-type]
                finally:
                    await queue.put(None)

            task = asyncio.create_task(work())
            while (event := await queue.get()) is not None:
                yield _sse(event.pop("type"), event)
            await task  # re-raises anything the graph raised
        except AssistantUnavailable as exc:
            failure = str(exc)
        except anthropic.APIError as exc:
            logger.warning("Claude call failed: %s", exc)
            failure = "Sorry, I couldn't answer just now. Please try again in a moment."
        except Exception:
            logger.exception("Assistant turn failed")
            failure = "Sorry, something went wrong. Please try again."

        latency = round((time.perf_counter() - started) * 1000)
        if ctx is None or failure is not None:
            await db.rollback()  # anything half-written by the failed turn
            reply = ChatMessage(
                created_at=_now(),
                session_id=chat_id,
                role="assistant",
                kind=MessageKind.INFO,
                content=failure or "",
            )
            db.add(reply)
            if ctx is not None:
                _usage_rows(db, ctx, None)
            await db.commit()
            await db.refresh(reply)
            yield _sse("done", (await _message_out(db, reply)).model_dump(mode="json"))
            return

        reply = ChatMessage(
            created_at=_now(),
            session_id=chat.id,
            role="assistant",
            kind=ctx.kind,
            content=ctx.content,
            meta={**ctx.meta, "language": ctx.language, "voice_question": voice},
            model=next((u.model for u in ctx.usages if u.step == "answer"), None),
            latency_ms=latency,
        )
        db.add(reply)
        await db.flush()
        cited = set(ctx.meta.get("citations", []))
        for s in ctx.sources:
            db.add(
                AnswerSource(
                    message_id=reply.id,
                    label=s.label,
                    kind=s.kind,
                    cited=s.label in cited,
                    title=s.title[:200],
                    heading=(s.heading or None) and s.heading[:400],
                    collection=s.collection,
                    text=s.text,
                    chunk_id=uuid.UUID(s.chunk_id) if s.chunk_id else None,
                    # For a photo source: the attachment it shows.
                    document_id=(
                        attached[int(s.label[1:]) - 1].id
                        if s.kind == "photo"
                        else uuid.UUID(s.document_id)
                        if s.document_id
                        else None
                    ),
                    score=s.score,
                )
            )
        for i, (v, u) in enumerate(ctx.verdicts, start=1):
            db.add(
                VerifierResult(
                    message_id=reply.id,
                    attempt=i,
                    verdict=v.verdict,
                    unsupported=v.unsupported_sentences,
                    concerns=[c.model_dump() for c in v.medicine_concerns],
                    red_flag=v.red_flag,
                    model=u.model,
                    latency_ms=u.latency_ms,
                )
            )
        _usage_rows(db, ctx, reply.id)
        records_read = [s.record_kind for s in ctx.sources if s.kind == "record"]
        if records_read:
            record(
                db,
                "assistant.read_records",
                actor_user_id=user.id,
                patient_id=patient.id if patient else None,
                subject_id=reply.id,
                details={"records": records_read},
            )
        record(
            db,
            "assistant.answer",
            actor_user_id=user.id,
            patient_id=patient.id if patient else None,
            subject_id=reply.id,
            details={
                "kind": ctx.kind,
                "route": (ctx.meta.get("route") or {}).get("intent"),
                "red_flag": ctx.flag.kind if ctx.flag else None,
                "sources": [s.label for s in ctx.sources],
                "cited": sorted(cited),
                "verdicts": [v.verdict for v, _ in ctx.verdicts],
                "models": sorted({u.model for u in ctx.usages}),
                "latency_ms": latency,
                "cost_usd": round(sum(u.cost_usd for u in ctx.usages), 5),
            },
        )
        if patient is not None:
            await _escalate(db, patient, ctx, chat.id, user_msg_id, text)
        chat.last_message_at = _now()
        await db.commit()
        await db.refresh(reply)
        yield _sse("done", (await _message_out(db, reply)).model_dump(mode="json"))


async def _escalate(
    db: AsyncSession,
    patient: Patient,
    ctx: graph.Ctx,
    chat_id: uuid.UUID,
    message_id: uuid.UUID,
    text: str,
) -> None:
    """Emergencies, questions the assistant couldn't answer, and requests for a person go
    to the patient's doctor's queue."""
    from app.modules.copilot.models import EscalationKind
    from app.modules.copilot.service import escalate

    if ctx.kind == MessageKind.EMERGENCY:
        kind, detail = EscalationKind.EMERGENCY, ctx.content
    elif ctx.kind == MessageKind.ABSTAIN:
        kind, detail = EscalationKind.UNANSWERED, None
    elif ctx.route_intent == "doctor":
        kind, detail = EscalationKind.ASKED_DOCTOR, None
    else:
        return
    await escalate(
        db,
        patient,
        kind,
        chat_session_id=chat_id,
        chat_message_id=message_id,
        excerpt=text,
        detail=detail,
    )


class _Closed:
    """Stands in for Claude when it can't be used: the guard and emergency steps don't need
    it; anything else ends the turn with the reason."""

    def __init__(self, reason: str) -> None:
        self.reason = reason

    async def route(self, data):  # type: ignore[no-untyped-def]
        raise AssistantUnavailable(self.reason)

    async def answer(self, context, history, on_text):  # type: ignore[no-untyped-def]
        raise AssistantUnavailable(self.reason)

    async def verify(self, material):  # type: ignore[no-untyped-def]
        raise AssistantUnavailable(self.reason)


def _usage_rows(db: AsyncSession, ctx: graph.Ctx, message_id: uuid.UUID | None) -> None:
    for u in ctx.usages:
        db.add(
            LlmUsage(
                message_id=message_id,
                step=u.step,
                model=u.model,
                input_tokens=u.input_tokens + u.cache_write_tokens,
                output_tokens=u.output_tokens,
                cache_read_tokens=u.cache_read_tokens,
                cost_usd=u.cost_usd,
            )
        )


# --- Booking confirmation and feedback ----------------------------------------------------


async def _own_message(db: AsyncSession, user: User, message_id: uuid.UUID) -> ChatMessage:
    m = await db.get(ChatMessage, message_id)
    chat = await db.get(ChatSession, m.session_id) if m else None
    if m is None or chat is None or chat.user_id != user.id:
        raise NotFoundError("Message not found.")
    return m


async def confirm_booking(
    db: AsyncSession, user: User, message_id: uuid.UUID, option: int | None = None
) -> ChatMessageOut:
    """The patient pressed "Confirm booking" (or picked one of several choices). Books
    through the same service as the app's booking screens, as the patient."""
    from app.modules.scheduling.service import book

    m = await _own_message(db, user, message_id)
    choices = [dict(c) for c in m.meta.get("booking_options") or []]
    if choices:
        if option is None or not 0 <= option < len(choices):
            raise ConflictError("Choose one of the times.", code="choose_option")
        if any(c.get("status") == "booked" for c in choices):
            return await _message_out(db, m)
        proposal = choices[option]
    else:
        proposal = dict(m.meta.get("booking") or {})
    if m.kind != MessageKind.BOOKING or not proposal:
        raise ConflictError("There's nothing to confirm here.", code="nothing_to_confirm")
    if proposal.get("status") == "booked":
        return await _message_out(db, m)

    def save(p: dict) -> None:
        if choices:
            choices[option] = p  # type: ignore[index]
            m.meta = {**m.meta, "booking_options": choices}
        else:
            m.meta = {**m.meta, "booking": p}

    try:
        appt = await book(
            db,
            user,
            BookIn(
                doctor_id=uuid.UUID(proposal["doctor_id"]),
                starts_at=datetime.fromisoformat(proposal["starts_at"]),
                consultation_type=proposal["consultation_type"],
                reason=proposal.get("reason"),
            ),
        )
    except ConflictError:
        proposal["status"] = "taken"
        save(proposal)
        await db.commit()
        raise
    proposal["status"] = "booked"
    proposal["appointment_id"] = str(appt.id)
    save(proposal)
    patient = await _patient(db, user)
    record(
        db,
        "assistant.book",
        actor_user_id=user.id,
        patient_id=patient.id if patient else None,
        subject_id=appt.id,
        details={
            "message_id": str(m.id),
            "doctor_id": proposal["doctor_id"],
            "starts_at": proposal["starts_at"],
        },
    )
    await db.commit()
    await db.refresh(m)
    return await _message_out(db, m)


async def feedback(
    db: AsyncSession, user: User, message_id: uuid.UUID, helpful: bool, note: str | None
) -> None:
    m = await _own_message(db, user, message_id)
    existing = await db.scalar(select(Feedback).where(Feedback.message_id == m.id))
    if existing is None:
        db.add(Feedback(message_id=m.id, helpful=helpful, note=(note or "").strip() or None))
    else:
        existing.helpful = helpful
        existing.note = (note or "").strip() or None
    await db.commit()
