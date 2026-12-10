"""Load sample data for local development. Safe to run more than once.

    python -m app.scripts.seed

Each seeder adds its rows only if they aren't there yet. Seeders are added as their tables
arrive: accounts and doctors in Phase 2, departments and schedules in Phase 3.
"""

import asyncio
from collections.abc import Awaitable, Callable

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import dispose_engine, get_session_factory

Seeder = Callable[[AsyncSession], Awaitable[str]]

SEEDERS: list[tuple[str, Seeder]] = []


async def run() -> None:
    if not SEEDERS:
        print("Nothing to seed yet: sample data arrives with the first tables in Phase 2.")
        return
    async with get_session_factory()() as session:
        for name, seeder in SEEDERS:
            result = await seeder(session)
            print(f"{name}: {result}")
        await session.commit()
    await dispose_engine()


if __name__ == "__main__":
    asyncio.run(run())
