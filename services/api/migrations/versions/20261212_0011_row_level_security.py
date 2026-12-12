"""row-level security and the restricted app role

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-12 10:00:00

Creates the carely_app login role (no superuser, no BYPASSRLS) that the API, worker and
scripts connect as, grants it the tables, makes the audit log append-only for it, and
turns on the row-level security policies in app.core.rls. Runs as the owner role.
"""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

from app.core import rls
from app.core.config import get_settings

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROLE = rls.APP_ROLE


def upgrade() -> None:
    op.execute(
        f"""DO $$ BEGIN
              IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{ROLE}') THEN
                CREATE ROLE {ROLE} NOLOGIN;
              END IF;
            END $$"""
    )
    op.execute(f"ALTER ROLE {ROLE} NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE")
    password = get_settings().app_db_password
    if password:
        # Bound as a literal by Postgres itself, so quotes in the password are safe.
        quoted = op.get_bind().execute(text("SELECT quote_literal(:p)"), {"p": password}).scalar()
        op.execute(f"ALTER ROLE {ROLE} LOGIN PASSWORD {quoted}")
    for statement in rls.statements():
        op.execute(statement)


def downgrade() -> None:
    tables = sorted(rls.covered_tables())
    for table in tables:
        op.execute(f"DROP POLICY IF EXISTS carely_access ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    op.execute("DROP FUNCTION IF EXISTS doctor_busy_times(uuid, timestamptz, timestamptz, uuid)")
    for fn in ("app_is_staff", "app_patient_id", "app_user_id", "app_role"):
        op.execute(f"DROP FUNCTION IF EXISTS {fn}()")
    op.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {ROLE}")
