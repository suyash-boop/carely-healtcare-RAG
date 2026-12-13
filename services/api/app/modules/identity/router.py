from typing import Annotated

from fastapi import APIRouter, Header, Response, status

from app.modules.identity import service
from app.modules.identity.deps import CurrentUser, DbSession
from app.modules.identity.schemas import (
    ChooseRoleIn,
    DemoAccountOut,
    DemoSignInIn,
    EmailStartIn,
    EmailStartOut,
    EmailVerifyIn,
    GoogleSignInIn,
    RefreshIn,
    SessionOut,
    UserOut,
)

router = APIRouter(tags=["auth"])

UserAgent = Annotated[str | None, Header()]


@router.post(
    "/auth/email/start",
    response_model=EmailStartOut,
    status_code=status.HTTP_202_ACCEPTED,
    name="start_email_sign_in",
    summary="Email a 6-digit sign-in code",
)
async def start_email(body: EmailStartIn) -> EmailStartOut:
    return await service.start_email_sign_in(body.email)


@router.post(
    "/auth/email/verify",
    response_model=SessionOut,
    name="verify_email_code",
    summary="Sign in (or sign up) with the emailed code",
)
async def verify_email(
    body: EmailVerifyIn, session: DbSession, user_agent: UserAgent = None
) -> SessionOut:
    return await service.verify_email_code(session, body.email, body.code, user_agent)


@router.get(
    "/auth/demo-accounts",
    response_model=list[DemoAccountOut],
    name="list_demo_accounts",
    summary="Accounts offered for one-tap demo sign-in (empty unless switched on)",
)
async def demo_accounts(session: DbSession) -> list[DemoAccountOut]:
    return await service.demo_accounts(session)


@router.post(
    "/auth/demo-sign-in",
    response_model=SessionOut,
    name="demo_sign_in",
    summary="One-tap sign-in to a listed demo account (temporary, for live demos)",
)
async def demo_sign_in(
    body: DemoSignInIn, session: DbSession, user_agent: UserAgent = None
) -> SessionOut:
    return await service.demo_sign_in(session, body.email, user_agent)


@router.post(
    "/auth/google",
    response_model=SessionOut,
    name="google_sign_in",
    summary="Sign in (or sign up) with a Google ID token",
)
async def google(
    body: GoogleSignInIn, session: DbSession, user_agent: UserAgent = None
) -> SessionOut:
    return await service.google_sign_in(session, body.id_token, user_agent)


@router.post(
    "/auth/refresh",
    response_model=SessionOut,
    name="refresh_session",
    summary="Swap a refresh token for new tokens",
)
async def refresh(body: RefreshIn, session: DbSession, user_agent: UserAgent = None) -> SessionOut:
    return await service.refresh_session(session, body.refresh_token, user_agent)


@router.post(
    "/auth/sign-out",
    status_code=status.HTTP_204_NO_CONTENT,
    name="sign_out",
    summary="End this session",
)
async def sign_out(body: RefreshIn, session: DbSession) -> Response:
    await service.sign_out(session, body.refresh_token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/auth/sign-out-everywhere",
    status_code=status.HTTP_204_NO_CONTENT,
    name="sign_out_everywhere",
    summary="End every session on every device",
)
async def sign_out_everywhere(user: CurrentUser, session: DbSession) -> Response:
    await service.sign_out_everywhere(session, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=UserOut, name="get_me", summary="The signed-in account")
async def me(user: CurrentUser, session: DbSession) -> UserOut:
    return await service.user_out(session, user)


@router.post(
    "/me/role",
    response_model=UserOut,
    name="choose_role",
    summary="Choose patient or doctor (once)",
)
async def set_role(body: ChooseRoleIn, user: CurrentUser, session: DbSession) -> UserOut:
    return await service.choose_role(session, user, body.role)
