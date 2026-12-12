"""Tokens and secrets.

- Access tokens: short-lived JWTs (HS256) carrying the user id and role.
- Refresh tokens: random opaque strings; only their SHA-256 hash is stored.
- One-time codes: stored as an HMAC, never in plain text.
"""

import hashlib
import hmac
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import get_settings
from app.core.errors import UnauthorizedError

ALGORITHM = "HS256"


@dataclass(frozen=True)
class AccessClaims:
    user_id: uuid.UUID
    role: str | None
    issued_at: int = 0  # seconds since the epoch


def create_access_token(user_id: uuid.UUID, role: str | None) -> tuple[str, int]:
    """Returns the token and its lifetime in seconds."""
    settings = get_settings()
    now = datetime.now(UTC)
    lifetime = timedelta(minutes=settings.access_token_minutes)
    payload = {
        "sub": str(user_id),
        "role": role,
        "type": "access",
        "iat": now,
        "exp": now + lifetime,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=ALGORITHM), int(
        lifetime.total_seconds()
    )


def decode_access_token(token: str) -> AccessClaims:
    try:
        payload = jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Your session has expired.", code="token_expired") from exc
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("Invalid access token.") from exc
    if payload.get("type") != "access":
        raise UnauthorizedError("Invalid access token.")
    try:
        user_id = uuid.UUID(payload["sub"])
    except (KeyError, ValueError) as exc:
        raise UnauthorizedError("Invalid access token.") from exc
    return AccessClaims(
        user_id=user_id, role=payload.get("role"), issued_at=int(payload.get("iat", 0))
    )


def new_refresh_token() -> tuple[str, str]:
    """Returns (token to give the client, hash to store)."""
    raw = secrets.token_urlsafe(48)
    return raw, hash_token(raw)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def new_otp_code() -> str:
    return f"{secrets.randbelow(10**6):06d}"


def hash_otp(email: str, code: str) -> str:
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, f"{email}:{code}".encode(), hashlib.sha256).hexdigest()


def otp_matches(email: str, code: str, stored_hash: str) -> bool:
    return hmac.compare_digest(hash_otp(email, code), stored_hash)


DOCUMENT_LINK_MINUTES = 5


def create_document_token(document_id: uuid.UUID, user_id: uuid.UUID) -> str:
    """A short-lived link token for opening one document in a browser or viewer, which can't
    send the Authorization header."""
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "doc": str(document_id),
        "type": "document",
        "iat": now,
        "exp": now + timedelta(minutes=DOCUMENT_LINK_MINUTES),
    }
    return jwt.encode(payload, get_settings().jwt_secret, algorithm=ALGORITHM)


def check_document_token(token: str, document_id: uuid.UUID) -> uuid.UUID:
    """Returns the user the link was made for."""
    try:
        payload = jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITHM])
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("This link has expired. Open the document again.") from exc
    if payload.get("type") != "document" or payload.get("doc") != str(document_id):
        raise UnauthorizedError("This link isn't valid.")
    return uuid.UUID(payload["sub"])


LINK_MINUTES = 10


def create_link_token(kind: str, object_id: uuid.UUID, user_id: uuid.UUID) -> str:
    """A short-lived token for one object, for players and viewers that can't send headers."""
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "obj": str(object_id),
        "type": f"link:{kind}",
        "iat": now,
        "exp": now + timedelta(minutes=LINK_MINUTES),
    }
    return jwt.encode(payload, get_settings().jwt_secret, algorithm=ALGORITHM)


def check_link_token(token: str, kind: str, object_id: uuid.UUID) -> uuid.UUID:
    try:
        payload = jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITHM])
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("This link has expired.") from exc
    if payload.get("type") != f"link:{kind}" or payload.get("obj") != str(object_id):
        raise UnauthorizedError("This link isn't valid.")
    return uuid.UUID(payload["sub"])
