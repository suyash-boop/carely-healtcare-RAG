from collections.abc import Callable, Coroutine
from typing import Annotated, Any

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import rls
from app.core.db import get_session
from app.core.errors import PermissionDeniedError, UnauthorizedError
from app.core.security import decode_access_token
from app.modules.identity.models import User

_bearer = HTTPBearer(auto_error=False, description="Access token from sign-in")

DbSession = Annotated[AsyncSession, Depends(get_session)]


async def get_current_user(
    session: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    if credentials is None:
        raise UnauthorizedError("Sign in to continue.")
    claims = decode_access_token(credentials.credentials)
    user = await session.get(User, claims.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Sign in to continue.", code="session_invalid")
    revoked = user.sessions_revoked_at
    if revoked is not None and claims.issued_at < int(revoked.timestamp()):
        raise UnauthorizedError("Please sign in again.", code="session_revoked")
    await rls.act_as(session, user)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_role(*roles: str) -> Callable[..., Coroutine[Any, Any, User]]:
    async def dependency(user: CurrentUser) -> User:
        if user.role not in roles:
            raise PermissionDeniedError("You don't have access to this.")
        return user

    return dependency
