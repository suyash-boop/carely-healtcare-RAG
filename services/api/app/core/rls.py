"""Row-level security: Postgres itself keeps one patient's records away from another's.

The API, worker and scripts connect as the restricted `carely_app` role, which can't bypass
these policies (the owner role, used only for migrations, can). Each transaction starts by
telling Postgres who is asking, through three settings: `app.role`, `app.user_id` and
`app.patient_id`. The roles:

- system: background jobs, scripts and trusted internal steps; sees everything.
- admin, doctor: staff; see every patient's rows. Which patients a doctor may open is
  still checked by the API (their care team), not by these policies.
- patient: only rows belonging to their own patient record.
- anonymous: a request before sign-in; no patient rows at all.

A new table holding patient data must be added below (a test fails until it is), with a
migration that runs `statements()` again.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import event, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

APP_ROLE = "carely_app"


@dataclass(frozen=True)
class Context:
    role: str
    user_id: uuid.UUID | None = None
    patient_id: uuid.UUID | None = None


SYSTEM = Context("system")
ANONYMOUS = Context("anonymous")

# Tables with a patient_id column: staff see all rows, a patient only their own.
PATIENT_TABLES = [
    "allergies",
    "appointments",
    "chat_sessions",
    "conditions",
    "consents",
    "copilot_drafts",
    "copilot_summaries",
    "dose_logs",
    "emergency_contacts",
    "encounters",
    "escalations",
    "lab_orders",
    "lab_results",
    "medication_requests",
    "medication_statements",
    "message_threads",
    "prescription_checks",
    "prescriptions",
    "readings",
    "vital_signs",
]
# Knowledge rows: an empty patient_id is the shared library, readable by everyone signed in
# or not; a patient's own uploads are theirs alone.
SHARED_OR_PATIENT_TABLES = ["source_documents", "chunks"]
# Rows owned by a user rather than a patient record.
USER_TABLES = {"patients": "user_id", "documents": "owner_user_id", "chat_attachments": "user_id"}
# Rows reachable only through a parent row the reader can see (the parent's policy applies).
CHILD_TABLES = {
    "chat_messages": ("session_id", "chat_sessions"),
    "thread_messages": ("thread_id", "message_threads"),
    "answer_sources": ("message_id", "chat_messages"),
    "verifier_results": ("message_id", "chat_messages"),
    "assistant_feedback": ("message_id", "chat_messages"),
}

_FUNCTIONS = [
    """CREATE OR REPLACE FUNCTION app_role() RETURNS text LANGUAGE sql STABLE AS
       $$ SELECT coalesce(nullif(current_setting('app.role', true), ''), 'anonymous') $$""",
    """CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS
       $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$""",
    """CREATE OR REPLACE FUNCTION app_patient_id() RETURNS uuid LANGUAGE sql STABLE AS
       $$ SELECT nullif(current_setting('app.patient_id', true), '')::uuid $$""",
    """CREATE OR REPLACE FUNCTION app_is_staff() RETURNS boolean LANGUAGE sql STABLE AS
       $$ SELECT app_role() IN ('system', 'admin', 'doctor') $$""",
    # Busy times on a doctor's calendar, for showing free slots to a patient without
    # letting them read other patients' appointments. Runs as the owner; times only.
    """CREATE OR REPLACE FUNCTION doctor_busy_times(
           doctor uuid, from_ts timestamptz, to_ts timestamptz, ignore_id uuid
       ) RETURNS TABLE (starts_at timestamptz, ends_at timestamptz)
       LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
         SELECT a.starts_at, a.ends_at FROM appointments a
         WHERE a.practitioner_id = doctor AND a.status = 'booked'
           AND a.starts_at < to_ts AND a.ends_at > from_ts
           AND (ignore_id IS NULL OR a.id <> ignore_id)
       $$""",
]


def _policy(table: str, using: str, check: str | None = None) -> list[str]:
    return [
        f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY",
        f"DROP POLICY IF EXISTS carely_access ON {table}",
        f"CREATE POLICY carely_access ON {table} TO {APP_ROLE} "
        f"USING ({using}) WITH CHECK ({check or using})",
    ]


def statements() -> list[str]:
    """The SQL that sets up the app role's privileges and every policy. Safe to run again.
    The role itself must already exist (the migration creates it; tests do too)."""
    out = list(_FUNCTIONS)
    out += [
        f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}",
        f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {APP_ROLE}",
        f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}",
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public "
        f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {APP_ROLE}",
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO {APP_ROLE}",
        "REVOKE EXECUTE ON FUNCTION doctor_busy_times(uuid, timestamptz, timestamptz, uuid) "
        "FROM PUBLIC",
        f"GRANT EXECUTE ON FUNCTION doctor_busy_times(uuid, timestamptz, timestamptz, uuid) "
        f"TO {APP_ROLE}",
        # The audit log is append-only for the app: rows can be added, never changed.
        f"REVOKE UPDATE, DELETE, TRUNCATE ON audit_events FROM {APP_ROLE}",
        f"""DO $$ BEGIN
              IF to_regclass('public.alembic_version') IS NOT NULL THEN
                REVOKE ALL ON alembic_version FROM {APP_ROLE};
              END IF;
            END $$""",
    ]
    own = "patient_id = app_patient_id()"
    for table in PATIENT_TABLES:
        out += _policy(table, f"app_is_staff() OR {own}")
    for table in SHARED_OR_PATIENT_TABLES:
        out += _policy(
            table, f"app_is_staff() OR patient_id IS NULL OR {own}", f"app_is_staff() OR {own}"
        )
    for table, column in USER_TABLES.items():
        out += _policy(table, f"app_is_staff() OR {column} = app_user_id()")
    for table, (column, parent) in CHILD_TABLES.items():
        out += _policy(table, f"EXISTS (SELECT 1 FROM {parent} p WHERE p.id = {table}.{column})")
    # The audit log: staff read it all; a user reads back only their own entries (needed
    # to write one, since an insert returns the new row). Entries without a patient record
    # (e.g. closing an account before onboarding) belong to the user who acted.
    mine = f"app_is_staff() OR {own} OR (patient_id IS NULL AND actor_user_id = app_user_id())"
    out += _policy("audit_events", mine)
    return out


def covered_tables() -> set[str]:
    return (
        set(PATIENT_TABLES)
        | set(SHARED_OR_PATIENT_TABLES)
        | set(USER_TABLES)
        | set(CHILD_TABLES)
        | {"audit_events"}
    )


# --- Telling Postgres who is asking ------------------------------------------------------

_SET = text(
    "SELECT set_config('app.role', :role, true), set_config('app.user_id', :user_id, true), "
    "set_config('app.patient_id', :patient_id, true)"
)


def _params(ctx: Context) -> dict[str, str]:
    return {
        "role": ctx.role,
        "user_id": str(ctx.user_id or ""),
        "patient_id": str(ctx.patient_id or ""),
    }


@event.listens_for(Session, "after_begin")
def _apply(session: Session, _transaction: object, connection: object) -> None:
    """Every transaction starts by saying who is asking. Sessions without a context
    (background jobs, scripts) act as the system."""
    ctx = session.info.get("rls", SYSTEM)
    connection.execute(_SET, _params(ctx))  # type: ignore[attr-defined]


async def set_context(session: AsyncSession, ctx: Context) -> None:
    """Changes who this session acts as, now and for its later transactions."""
    session.info["rls"] = ctx
    if session.in_transaction():
        await session.execute(_SET, _params(ctx))


async def act_as(session: AsyncSession, user: object) -> None:
    """Makes the session act as a signed-in user: staff, or a patient limited to their own
    records."""
    from app.modules.identity.models import Role
    from app.modules.patients.models import Patient

    role = str(getattr(user, "role", ""))
    user_id = getattr(user, "id", None)
    if role != Role.PATIENT:
        await set_context(session, Context(role, user_id))
        return
    # The patient record is found by user id, which its policy allows, then the rest of
    # the patient's rows by that record's id.
    await set_context(session, Context("patient", user_id))
    patient_id = await session.scalar(select(Patient.id).where(Patient.user_id == user_id))
    await set_context(session, Context("patient", user_id, patient_id))


def mark_anonymous(session: AsyncSession) -> None:
    """A request session starts with no patient access until sign-in is checked."""
    session.info["rls"] = ANONYMOUS
