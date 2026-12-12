import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from app.core import rls
from app.core.config import get_settings
from app.models import metadata

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = metadata


def _url() -> str:
    """Migrations run as the owner role; the app itself connects as carely_app."""
    settings = get_settings()
    return settings.migration_database_url or settings.database_url


def run_migrations_offline() -> None:
    context.configure(
        url=_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def _sync_app_role_password(connection: Connection) -> None:
    """Keeps the carely_app password in step with APP_DB_PASSWORD on every run, so rotating
    it is: change the setting, run the migrations, restart the app."""
    password = get_settings().app_db_password
    if not password:
        return
    exists = connection.execute(
        text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": rls.APP_ROLE}
    ).scalar()
    if exists:
        quoted = connection.execute(text("SELECT quote_literal(:p)"), {"p": password}).scalar()
        connection.execute(text(f"ALTER ROLE {rls.APP_ROLE} LOGIN PASSWORD {quoted}"))


def _run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()
        _sync_app_role_password(connection)


async def run_migrations_online() -> None:
    engine = create_async_engine(_url())
    async with engine.connect() as connection:
        await connection.run_sync(_run)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
