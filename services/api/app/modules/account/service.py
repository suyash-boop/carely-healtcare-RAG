"""The signed-in person's own account: email preferences, a copy of their data, and
closing the account."""

from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, PermissionDeniedError
from app.modules.account.schemas import Preferences, PreferencesIn
from app.modules.assistant.models import ChatMessage, ChatSession
from app.modules.audit.service import record
from app.modules.clinical import service as clinical
from app.modules.identity.models import EMAIL_PREFERENCES, RefreshToken, User
from app.modules.messaging.models import MessageThread, ThreadMessage
from app.modules.patients import service as patients
from app.modules.patients.service import get_or_create_patient
from app.modules.practitioners.models import Practitioner
from app.modules.scheduling import service as scheduling


def preferences(user: User) -> Preferences:
    stored = user.preferences or {}
    return Preferences(**{k: bool(stored.get(k, True)) for k in EMAIL_PREFERENCES})


async def save_preferences(session: AsyncSession, user: User, data: PreferencesIn) -> Preferences:
    changes = data.model_dump(exclude_none=True)
    user.preferences = {**(user.preferences or {}), **changes}
    await session.commit()
    return preferences(user)


async def export(session: AsyncSession, user: User) -> dict:
    """Everything the app holds about a patient, in one readable file."""
    if user.role != "patient":
        raise PermissionDeniedError("Data download is for patient accounts.")
    patient = await get_or_create_patient(session, user.id)

    chats = []
    for c in (
        await session.scalars(
            select(ChatSession)
            .where(ChatSession.user_id == user.id)
            .order_by(ChatSession.created_at)
        )
    ).all():
        msgs = (
            await session.scalars(
                select(ChatMessage)
                .where(ChatMessage.session_id == c.id)
                .order_by(ChatMessage.created_at)
            )
        ).all()
        chats.append(
            {
                "title": c.title,
                "messages": [
                    {
                        "role": m.role,
                        "kind": m.kind,
                        "text": m.content,
                        "photos": len((m.meta or {}).get("attachments") or []),
                        "at": m.created_at.isoformat(),
                    }
                    for m in msgs
                ],
            }
        )

    conversations = []
    for t in (
        await session.scalars(select(MessageThread).where(MessageThread.patient_id == patient.id))
    ).all():
        doc = await session.get(Practitioner, t.practitioner_id)
        msgs = (
            await session.scalars(
                select(ThreadMessage)
                .where(ThreadMessage.thread_id == t.id)
                .order_by(ThreadMessage.created_at)
            )
        ).all()
        conversations.append(
            {
                "doctor": doc.full_name if doc else None,
                "messages": [
                    {"from": m.sender, "text": m.body, "at": m.created_at.isoformat()} for m in msgs
                ],
            }
        )

    visits = [
        *await scheduling.list_for_patient(session, user, "upcoming"),
        *await scheduling.list_for_patient(session, user, "past"),
    ]
    record(session, "account.export", actor_user_id=user.id, patient_id=patient.id)
    await session.commit()
    return {
        "exported_at": datetime.now(UTC).isoformat(),
        "account": {"email": user.email, "created_at": user.created_at.isoformat()},
        "profile": patients.to_out(patient).model_dump(mode="json"),
        "visits": [v.model_dump(mode="json") for v in visits],
        "medicines": [
            m.model_dump(mode="json") for m in await clinical.my_medicines(session, patient)
        ],
        "prescriptions": [
            p.model_dump(mode="json") for p in await clinical.my_prescriptions(session, patient)
        ],
        "tests": [x.model_dump(mode="json") for x in await clinical.my_labs(session, patient)],
        "reports": [r.model_dump(mode="json") for r in await clinical.my_reports(session, patient)],
        "assistant_chats": chats,
        "messages_with_doctors": conversations,
    }


async def close(session: AsyncSession, user: User, confirm: str) -> None:
    """Closes a patient's account: no more sign-ins, every session ends. Health records stay
    with the hospital for as long as the law requires; the account itself can't be used."""
    if user.role != "patient":
        raise PermissionDeniedError(
            "Doctor accounts are closed by the hospital. Ask an administrator."
        )
    if confirm.strip().upper() != "CLOSE":
        raise AppError("Type CLOSE to confirm.", code="confirm_required")
    now = datetime.now(UTC)
    user.is_active = False
    user.closed_at = now
    user.sessions_revoked_at = now
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    record(session, "account.closed", actor_user_id=user.id)
    await session.commit()
