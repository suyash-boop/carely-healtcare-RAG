"""Sending email through Resend. Without an API key (local development), emails are logged."""

import logging

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"


def send_email(to: str, subject: str, html: str, text: str) -> None:
    settings = get_settings()
    if not settings.resend_api_key:
        logger.info("Email not sent (no RESEND_API_KEY). Subject: %s\n%s", subject, text)
        return
    response = httpx.post(
        RESEND_URL,
        headers={"Authorization": f"Bearer {settings.resend_api_key}"},
        json={
            "from": settings.email_from,
            "to": [to],
            "subject": subject,
            "html": html,
            "text": text,
        },
        timeout=10,
    )
    response.raise_for_status()
