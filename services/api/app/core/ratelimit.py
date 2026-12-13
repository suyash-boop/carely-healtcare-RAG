"""Rate limits: stop one person or one address from flooding sign-in, the assistant or uploads.

Counts live in Redis in fixed windows. A signed-in request is counted against its user
(from the access token, without a database lookup), anything else against its client
address. Behind Caddy the address comes from X-Forwarded-For, which uvicorn trusts when
started with --proxy-headers. If Redis is unreachable, requests are let through: a broken
counter shouldn't take the hospital's app down.
"""

import json
import logging
import re
import time
from dataclasses import dataclass

from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import get_settings
from app.core.errors import error_body
from app.core.redis import get_redis

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Rule:
    name: str
    method: str
    path: re.Pattern[str]
    limit: int
    seconds: int
    by: str = "user"  # "user" (falls back to the address when signed out) or "ip"


def _rule(name: str, method: str, path: str, limit: int, seconds: int, by: str = "user") -> Rule:
    return Rule(name, method, re.compile(path), limit, seconds, by)


RULES = [
    # Sign-in, per address (sign-in code emails also have their own per-email limits).
    _rule("sign_in_start", "POST", r"^/auth/email/start$", 20, 3600, "ip"),
    _rule("sign_in_verify", "POST", r"^/auth/email/verify$", 30, 600, "ip"),
    _rule("sign_in_google", "POST", r"^/auth/google$", 30, 600, "ip"),
    _rule("sign_in_demo", "POST", r"^/auth/demo-sign-in$", 30, 600, "ip"),
    _rule("refresh", "POST", r"^/auth/refresh$", 120, 600, "ip"),
    # The assistant and copilot spend money on every call.
    _rule("assistant_message", "POST", r"^/assistant/sessions/[^/]+/messages$", 30, 600),
    _rule("transcribe", "POST", r"^/assistant/transcribe$", 30, 600),
    _rule("read_aloud", "POST", r"^/assistant/messages/[^/]+/speech$", 60, 600),
    _rule("photo_upload", "POST", r"^/assistant/attachments$", 30, 600),
    _rule("copilot", "POST", r"^/copilot/(patients|encounters|handover|threads)/", 60, 600),
    # Messages and uploads.
    _rule("message_send", "POST", r"^/messages/threads/[^/]+/messages$", 60, 600),
    _rule("document_upload", "POST", r"^/documents$", 30, 3600),
    _rule("library_upload", "POST", r"^/admin/knowledge/collections/[^/]+/documents$", 60, 3600),
]
# Every request, per address: a backstop against floods and scrapers.
BACKSTOP = _rule("any", "*", r"", 600, 60, "ip")


def _client_ip(scope: Scope) -> str:
    client = scope.get("client")
    return client[0] if client else "unknown"


def _user_id(scope: Scope) -> str | None:
    for name, value in scope.get("headers", []):
        if name == b"authorization":
            raw = value.decode("latin-1")
            if raw.lower().startswith("bearer "):
                from app.core.security import decode_access_token

                try:
                    return str(decode_access_token(raw[7:]).user_id)
                except Exception:
                    return None  # the endpoint will refuse it; count by address meanwhile
    return None


async def _over_limit(rule: Rule, who: str) -> int:
    """Counts this request; returns the seconds to wait if it's over the limit, else 0."""
    now = int(time.time())
    window = now // rule.seconds
    key = f"rl:{rule.name}:{who}:{window}"
    redis = get_redis()
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, rule.seconds + 5)
    if count > rule.limit:
        return (window + 1) * rule.seconds - now
    return 0


class RateLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not get_settings().rate_limits_enabled:
            await self.app(scope, receive, send)
            return
        method, path = scope["method"], scope["path"]
        ip = _client_ip(scope)
        try:
            wait = await _over_limit(BACKSTOP, ip)
            rule = next((r for r in RULES if r.method == method and r.path.match(path)), None)
            if not wait and rule is not None:
                who = (_user_id(scope) if rule.by == "user" else None) or f"ip:{ip}"
                wait = await _over_limit(rule, who)
        except Exception:
            logger.warning("Rate limiting skipped: Redis unavailable", exc_info=True)
            wait = 0
        if not wait:
            await self.app(scope, receive, send)
            return
        body = json.dumps(
            error_body(
                "too_many_requests",
                f"Too many requests. Try again in {wait} seconds.",
                {"retry_after": wait},
            )
        ).encode()
        await send(
            {
                "type": "http.response.start",
                "status": 429,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"retry-after", str(wait).encode()),
                    (b"content-length", str(len(body)).encode()),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body})
