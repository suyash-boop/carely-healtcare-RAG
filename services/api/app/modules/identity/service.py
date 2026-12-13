"""Sign-in: emailed one-time codes, Google, token refresh and roles."""

import asyncio
import json
import logging
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import rls
from app.core.config import get_settings
from app.core.errors import AppError, ConflictError, TooManyRequestsError, UnauthorizedError
from app.core.redis import get_redis
from app.core.security import (
    create_access_token,
    hash_otp,
    hash_token,
    new_otp_code,
    new_refresh_token,
    otp_matches,
)
from app.modules.identity.models import RefreshToken, Role, User
from app.modules.identity.schemas import (
    DemoAccountOut,
    EmailStartOut,
    OnboardingStatus,
    SessionOut,
    UserOut,
)

logger = logging.getLogger(__name__)


def _norm(email: str) -> str:
    return email.strip().lower()


def _code_key(email: str) -> str:
    return f"otp:code:{email}"


# --- Email one-time codes -------------------------------------------------------------


async def start_email_sign_in(email: str) -> EmailStartOut:
    settings = get_settings()
    email = _norm(email)
    redis = get_redis()

    cooldown_key = f"otp:cooldown:{email}"
    if not await redis.set(cooldown_key, "1", ex=settings.otp_resend_seconds, nx=True):
        wait = await redis.ttl(cooldown_key)
        raise TooManyRequestsError(
            "Please wait before asking for another code.",
            details={"retry_after_seconds": max(wait, 1)},
        )

    sends_key = f"otp:sends:{email}"
    sends = await redis.incr(sends_key)
    if sends == 1:
        await redis.expire(sends_key, 3600)
    if sends > settings.otp_max_sends_per_hour:
        raise TooManyRequestsError(
            "Too many codes requested. Try again in an hour.",
            details={"retry_after_seconds": max(await redis.ttl(sends_key), 1)},
        )

    code = new_otp_code()
    await redis.set(
        _code_key(email),
        json.dumps({"hash": hash_otp(email, code), "attempts": 0}),
        ex=settings.otp_ttl_seconds,
    )

    from app.modules.notifications.service import queue_login_code_email

    queue_login_code_email(email, code, minutes=settings.otp_ttl_seconds // 60)

    return EmailStartOut(
        resend_after_seconds=settings.otp_resend_seconds,
        expires_in_seconds=settings.otp_ttl_seconds,
        dev_code=code if settings.expose_dev_codes else None,
    )


async def verify_email_code(
    session: AsyncSession, email: str, code: str, user_agent: str | None
) -> SessionOut:
    settings = get_settings()
    email = _norm(email)
    redis = get_redis()
    key = _code_key(email)

    raw = await redis.get(key)
    if raw is None:
        raise UnauthorizedError("That code has expired. Ask for a new one.", code="code_expired")
    stored = json.loads(raw)

    if not otp_matches(email, code, stored["hash"]):
        attempts = stored["attempts"] + 1
        left = settings.otp_max_attempts - attempts
        if left <= 0:
            await redis.delete(key)
            raise UnauthorizedError(
                "Too many wrong codes. Ask for a new one.", code="code_attempts_exceeded"
            )
        stored["attempts"] = attempts
        await redis.set(key, json.dumps(stored), keepttl=True)
        raise UnauthorizedError(
            "That code isn't right.", code="code_invalid", details={"attempts_left": left}
        )

    await redis.delete(key)
    user = await _get_or_create_user(session, email=email)
    return await _start_session(session, user, user_agent)


# --- Demo sign-in (TEMPORARY: live demos only) -----------------------------------------
# One tap, no code, for a fixed list of existing accounts set on the server. Off unless
# DEMO_SIGN_IN_EMAILS and DEMO_SIGN_IN_UNTIL are both set; switches itself off at that time.


async def demo_accounts(session: AsyncSession) -> list[DemoAccountOut]:
    emails = get_settings().demo_sign_in_list()
    if not emails:
        return []
    from app.modules.patients.models import Patient
    from app.modules.practitioners.models import Practitioner

    # Names live in patient and doctor records, which row-level security hides from a
    # signed-out request; this read-only lookup of the listed accounts runs as the system.
    await rls.set_context(session, rls.SYSTEM)
    users = (await session.scalars(select(User).where(User.email.in_(emails)))).all()
    by_email = {u.email: u for u in users if u.is_active}
    out = []
    for email in emails:  # in the order the server lists them
        user = by_email.get(email)
        if user is None:
            continue
        name: str | None = None
        if user.role == Role.DOCTOR:
            name = await session.scalar(
                select(Practitioner.full_name).where(Practitioner.user_id == user.id)
            )
        elif user.role == Role.PATIENT:
            row = (
                await session.execute(
                    select(Patient.first_name, Patient.last_name).where(Patient.user_id == user.id)
                )
            ).first()
            if row:
                name = " ".join(p for p in row if p) or None
        out.append(DemoAccountOut(email=email, role=str(user.role or ""), name=name))
    await rls.set_context(session, rls.ANONYMOUS)
    return out


async def demo_sign_in(session: AsyncSession, email: str, user_agent: str | None) -> SessionOut:
    email = _norm(email)
    if email not in get_settings().demo_sign_in_list():
        raise UnauthorizedError(
            "Quick sign-in isn't available for this account.", code="demo_unavailable"
        )
    user = await session.scalar(select(User).where(User.email == email))
    if user is None or not user.is_active:
        raise UnauthorizedError(
            "Quick sign-in isn't available for this account.", code="demo_unavailable"
        )
    logger.warning("Demo sign-in used (role %s)", user.role)
    return await _start_session(session, user, user_agent)


# --- Google -----------------------------------------------------------------------------


def _verify_google_token(token: str) -> dict:
    """Checks the token's signature, expiry and audience with Google's public keys."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    audiences = get_settings().google_client_id_list
    if not audiences:
        raise AppError(
            "Google sign-in isn't configured on the server.", code="google_not_configured"
        )
    request = google_requests.Request()
    last_error: Exception | None = None
    for audience in audiences:
        try:
            return id_token.verify_oauth2_token(token, request, audience)
        except ValueError as exc:
            last_error = exc
    raise UnauthorizedError("Google sign-in failed. Try again.") from last_error


async def google_sign_in(session: AsyncSession, token: str, user_agent: str | None) -> SessionOut:
    claims = await asyncio.to_thread(_verify_google_token, token)
    if not claims.get("email") or not claims.get("email_verified"):
        raise UnauthorizedError("Your Google account's email isn't verified.")
    email = _norm(claims["email"])
    sub = str(claims["sub"])

    user = await session.scalar(select(User).where(User.google_sub == sub))
    if user is None:
        user = await _get_or_create_user(session, email=email)
        if user.google_sub and user.google_sub != sub:
            raise ConflictError("This email is linked to a different Google account.")
        user.google_sub = sub
    return await _start_session(session, user, user_agent)


# --- Sessions ---------------------------------------------------------------------------


async def _get_or_create_user(session: AsyncSession, *, email: str) -> User:
    user = await session.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email, is_active=True)
        session.add(user)
        await session.flush()
        logger.info("New account created")
    if not user.is_active:
        raise UnauthorizedError("This account is disabled.", code="account_disabled")
    return user


async def _issue(
    session: AsyncSession, user: User, family_id: uuid.UUID, user_agent: str | None
) -> tuple[str, RefreshToken]:
    raw, digest = new_refresh_token()
    token = RefreshToken(
        user_id=user.id,
        family_id=family_id,
        token_hash=digest,
        expires_at=datetime.now(UTC) + timedelta(days=get_settings().refresh_token_days),
        user_agent=(user_agent or "")[:255] or None,
    )
    session.add(token)
    await session.flush()
    return raw, token


async def _session_out(session: AsyncSession, user: User, refresh_raw: str) -> SessionOut:
    await rls.act_as(session, user)
    access, lifetime = create_access_token(user.id, user.role)
    return SessionOut(
        access_token=access,
        refresh_token=refresh_raw,
        expires_in=lifetime,
        user=await user_out(session, user),
    )


async def _start_session(session: AsyncSession, user: User, user_agent: str | None) -> SessionOut:
    user.last_login_at = datetime.now(UTC)
    raw, _ = await _issue(session, user, uuid.uuid4(), user_agent)
    out = await _session_out(session, user, raw)
    await session.commit()
    return out


async def refresh_session(session: AsyncSession, raw: str, user_agent: str | None) -> SessionOut:
    token = await session.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw)).with_for_update()
    )
    if token is None:
        raise UnauthorizedError("Please sign in again.", code="session_invalid")

    now = datetime.now(UTC)
    if token.revoked_at is not None:
        # A rotated token was used again: someone may have copied it. End the whole session.
        await session.execute(
            update(RefreshToken)
            .where(RefreshToken.family_id == token.family_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        # Access tokens from that session may be in the same hands: refuse them too.
        await session.execute(
            update(User).where(User.id == token.user_id).values(sessions_revoked_at=now)
        )
        await session.commit()
        logger.warning("Refresh token reuse detected; session family revoked")
        raise UnauthorizedError("Please sign in again.", code="session_revoked")
    if token.expires_at <= now:
        raise UnauthorizedError(
            "Your session has expired. Please sign in again.", code="session_expired"
        )

    user = await session.get(User, token.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Please sign in again.", code="session_invalid")

    new_raw, new_token = await _issue(session, user, token.family_id, user_agent)
    token.revoked_at = now
    token.replaced_by_id = new_token.id
    out = await _session_out(session, user, new_raw)
    await session.commit()
    return out


async def sign_out_everywhere(session: AsyncSession, user: User) -> None:
    """Ends every session on every device: refresh tokens stop working at once, and access
    tokens already handed out are refused from now on."""
    now = datetime.now(UTC)
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    user.sessions_revoked_at = now
    await session.commit()
    logger.info("Signed out everywhere")


async def sign_out(session: AsyncSession, raw: str) -> None:
    token = await session.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw))
    )
    if token is not None:
        await session.execute(
            update(RefreshToken)
            .where(RefreshToken.family_id == token.family_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
        await session.commit()


# --- Roles and onboarding status --------------------------------------------------------


async def onboarding_status(session: AsyncSession, user: User) -> OnboardingStatus:
    if user.role is None:
        return "choose_role"
    if user.role == Role.PATIENT:
        from app.modules.patients.service import is_onboarding_complete

        return (
            "complete" if await is_onboarding_complete(session, user.id) else "patient_onboarding"
        )
    if user.role == Role.DOCTOR:
        from app.modules.practitioners.service import verification_status

        status = await verification_status(session, user.id)
        return {
            "approved": "complete",
            "pending": "doctor_pending",
            "rejected": "doctor_rejected",
        }.get(status, "doctor_onboarding")
    return "complete"


async def user_out(session: AsyncSession, user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        role=user.role,  # type: ignore[arg-type]
        status=await onboarding_status(session, user),
    )


async def choose_role(session: AsyncSession, user: User, role: str) -> UserOut:
    if user.role == role:
        return await user_out(session, user)
    if user.role is not None:
        raise ConflictError("Your account type is already set.", code="role_already_set")
    user.role = role
    await session.commit()
    return await user_out(session, user)
