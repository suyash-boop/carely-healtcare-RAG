"""Make an account an admin (creating it if needed). Admins approve doctors.

    python -m app.scripts.create_admin you@example.com

The person then signs in with that email like anyone else.
"""

import asyncio
import sys

from sqlalchemy import select

import app.models  # noqa: F401  (loads every table, so foreign keys resolve)
from app.core.db import dispose_engine, get_session_factory
from app.modules.identity.models import Role, User


async def run(email: str) -> None:
    email = email.strip().lower()
    async with get_session_factory()() as session:
        user = await session.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(email=email, role=Role.ADMIN, is_active=True)
            session.add(user)
            action = "Created"
        else:
            user.role = Role.ADMIN
            action = "Updated"
        await session.commit()
    await dispose_engine()
    print(f"{action} admin: {email}")


if __name__ == "__main__":
    if len(sys.argv) != 2 or "@" not in sys.argv[1]:
        raise SystemExit("usage: python -m app.scripts.create_admin <email>")
    asyncio.run(run(sys.argv[1]))
