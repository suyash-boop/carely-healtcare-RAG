"""Sending email through Resend's REST API.

Emails are logged instead of sent when there is no API key, or when the recipient is at a
reserved domain (example.com, *.test, ...): the local test accounts use those, and sending
to them would bounce and hurt the sending domain's reputation. Outside production the log
includes the text (sign-in codes are shown on screen in development anyway); in
production it never does.
"""

import logging
import re
from html import escape

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"

# RFC 2606 / RFC 6761 names that can never receive mail.
_RESERVED_DOMAINS = ("example.com", "example.org", "example.net")
_RESERVED_TLDS = ("test", "example", "invalid", "localhost")

# Where the layout lets email.py add a "this was for ..." note when redirecting.
REDIRECT_MARKER = "<!--carely:redirect-->"

_TAG_VALUE = re.compile(r"[^A-Za-z0-9_-]")


class EmailTemporaryError(Exception):
    """Resend is rate limiting or having trouble: worth retrying."""


class EmailRejectedError(Exception):
    """Resend refused the email (bad address, bad request, ...): retrying won't help."""


def is_reserved_address(address: str) -> bool:
    local, at, domain = address.strip().rpartition("@")
    domain = domain.lower().rstrip(".")
    if not (local and at and domain):
        return True
    if any(domain == d or domain.endswith("." + d) for d in _RESERVED_DOMAINS):
        return True
    return domain.rpartition(".")[2] in _RESERVED_TLDS


def mask_address(address: str) -> str:
    """a***@domain.com, for production logs."""
    local, _, domain = address.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


def _log_unsent(reason: str, to: str, kind: str, subject: str, text: str) -> None:
    if get_settings().is_production:
        logger.info("Email not sent (%s): kind=%s to=%s", reason, kind, mask_address(to))
    else:
        logger.info("Email not sent (%s) to %s. Subject: %s\n%s", reason, to, subject, text)


def _redirect_note(original: str) -> tuple[str, str]:
    html = (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">'
        '<tr><td style="padding:10px 14px;background-color:#FFF2DB;border-radius:8px;'
        "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;"
        'font-size:13px;line-height:20px;color:#8F5500">'
        f"Development copy. This email was for {escape(original)}.</td></tr></table>"
        '<div style="height:16px;line-height:16px;font-size:16px">&nbsp;</div>'
    )
    return html, f"[Development copy. This email was for {original}.]\n\n"


def send_email(
    to: str,
    subject: str,
    html: str,
    text: str,
    *,
    kind: str = "general",
    idempotency_key: str | None = None,
) -> str | None:
    """Send one email. Returns Resend's message id, or None when it was only logged.

    Raises EmailTemporaryError or httpx.TransportError when a retry may help, and
    EmailRejectedError when it won't.
    """
    settings = get_settings()
    recipient = to
    redirect = settings.email_redirect_to.strip()
    if redirect and settings.is_production:
        logger.warning("EMAIL_REDIRECT_TO is ignored in production.")
    elif redirect and redirect.lower() != to.lower():
        note_html, note_text = _redirect_note(to)
        if REDIRECT_MARKER in html:
            html = html.replace(REDIRECT_MARKER, note_html, 1)
        else:
            html = note_html + html
        text = note_text + text
        recipient = redirect

    if not settings.resend_api_key:
        _log_unsent("no RESEND_API_KEY", recipient, kind, subject, text)
        return None
    if is_reserved_address(recipient):
        _log_unsent("reserved domain", recipient, kind, subject, text)
        return None

    headers = {"Authorization": f"Bearer {settings.resend_api_key}"}
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key[:256]
    payload: dict = {
        "from": settings.email_from,
        "to": [recipient],
        "subject": subject,
        "html": html,
        "text": text,
        "tags": [
            {"name": "kind", "value": _TAG_VALUE.sub("_", kind)[:256]},
            {"name": "environment", "value": settings.environment},
        ],
    }
    if settings.email_reply_to.strip():
        payload["reply_to"] = [settings.email_reply_to.strip()]

    response = httpx.post(RESEND_URL, headers=headers, json=payload, timeout=10)
    if response.is_success:
        message_id = (response.json() or {}).get("id")
        logger.info("Email sent: kind=%s id=%s", kind, message_id)
        return message_id

    try:
        error = response.json()
    except ValueError:
        error = {}
    name = error.get("name", "") if isinstance(error, dict) else ""
    message = error.get("message", "") if isinstance(error, dict) else ""
    status = response.status_code
    if status == 429 or status >= 500 or name == "concurrent_idempotent_requests":
        logger.warning("Resend busy (%s %s), will retry: kind=%s", status, name, kind)
        raise EmailTemporaryError(f"Resend returned {status} {name}")
    logger.error(
        "Resend rejected email, not retrying: kind=%s to=%s status=%s %s: %s",
        kind,
        mask_address(recipient),
        status,
        name,
        message,
    )
    raise EmailRejectedError(f"Resend returned {status} {name}: {message}")
