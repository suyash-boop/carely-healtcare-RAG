import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.models import AuditEvent


def record(
    session: AsyncSession,
    action: str,
    *,
    actor_user_id: uuid.UUID | None,
    patient_id: uuid.UUID | None = None,
    subject_id: uuid.UUID | None = None,
    details: dict | None = None,
) -> AuditEvent:
    """Adds an audit row to the session; it's written with the caller's commit."""
    event = AuditEvent(
        action=action,
        actor_user_id=actor_user_id,
        patient_id=patient_id,
        subject_id=subject_id,
        details=details or {},
    )
    session.add(event)
    return event
