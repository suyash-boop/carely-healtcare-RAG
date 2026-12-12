"""Sending through Resend (mocked: these tests never reach the network) and the templates."""

import inspect
import logging

import httpx
import pytest

from app.core.config import Settings
from app.modules.notifications import email as email_module
from app.modules.notifications import templates
from app.modules.notifications.email import (
    EmailRejectedError,
    EmailTemporaryError,
    is_reserved_address,
    send_email,
)
from app.modules.notifications.tasks import idempotency_key, send_email_task


class FakeResend:
    """Stands in for httpx.post: records each call and replies with the next status."""

    def __init__(self, *statuses: int) -> None:
        self.statuses = list(statuses) or [200]
        self.calls: list[dict] = []

    def __call__(self, url: str, *, headers: dict, json: dict, timeout: float) -> httpx.Response:
        self.calls.append({"url": url, "headers": headers, "json": json})
        status = self.statuses.pop(0) if len(self.statuses) > 1 else self.statuses[0]
        request = httpx.Request("POST", url)
        if status == 200:
            return httpx.Response(200, json={"id": f"msg-{len(self.calls)}"}, request=request)
        body = {"statusCode": status, "name": "validation_error", "message": "Invalid `to`"}
        return httpx.Response(status, json=body, request=request)


def _settings(monkeypatch: pytest.MonkeyPatch, **overrides) -> Settings:
    values = {
        "environment": "development",
        "resend_api_key": "re_test_key",
        "email_from": "Carely <carely@sender.test-domain.com>",
        "email_redirect_to": "",
        "email_reply_to": "",
        **overrides,
    }
    settings = Settings(_env_file=None, **values)
    monkeypatch.setattr(email_module, "get_settings", lambda: settings)
    return settings


@pytest.fixture
def resend(monkeypatch: pytest.MonkeyPatch) -> FakeResend:
    fake = FakeResend()
    monkeypatch.setattr(email_module.httpx, "post", fake)
    return fake


@pytest.mark.parametrize(
    "address",
    [
        "asha.rao.test@example.com",
        "rohan.mehta@EXAMPLE.com",
        "a@mail.example.org",
        "a@example.net",
        "a@clinic.test",
        "a@host.example",
        "a@nowhere.invalid",
        "a@app.localhost",
        "a@localhost",
        "no-at-sign",
    ],
)
def test_reserved_addresses(address: str) -> None:
    assert is_reserved_address(address)


@pytest.mark.parametrize("address", ["delivered@resend.dev", "a@gmail.com", "a@examples.com"])
def test_real_addresses(address: str) -> None:
    assert not is_reserved_address(address)


def test_reserved_domains_are_never_sent(monkeypatch, resend) -> None:
    _settings(monkeypatch)
    assert send_email("asha.rao.test@example.com", "S", "<p>h</p>", "t") is None
    assert send_email("lab.admin@clinic.test", "S", "<p>h</p>", "t") is None
    assert resend.calls == []


def test_no_key_logs_instead(monkeypatch, resend) -> None:
    _settings(monkeypatch, resend_api_key="")
    assert send_email("delivered@resend.dev", "S", "<p>h</p>", "t") is None
    assert resend.calls == []


def test_production_logs_never_include_the_body(monkeypatch, resend, caplog) -> None:
    _settings(monkeypatch, environment="production", resend_api_key="")
    subject, html, text = templates.login_code("482915", 10)
    with caplog.at_level(logging.INFO, logger=email_module.__name__):
        send_email("someone@example.com", subject, html, text, kind="login_code")
    assert "482915" not in caplog.text
    assert "s***@example.com" in caplog.text


def test_sends_with_tags_reply_to_and_idempotency_key(monkeypatch, resend) -> None:
    _settings(monkeypatch, email_reply_to="help@sender.test-domain.com")
    message_id = send_email(
        "delivered@resend.dev", "S", "<p>h</p>", "t", kind="login_code", idempotency_key="k/1"
    )
    assert message_id == "msg-1"
    call = resend.calls[0]
    assert call["headers"]["Idempotency-Key"] == "k/1"
    assert call["json"]["to"] == ["delivered@resend.dev"]
    assert call["json"]["reply_to"] == ["help@sender.test-domain.com"]
    assert {"name": "kind", "value": "login_code"} in call["json"]["tags"]


def test_no_reply_to_by_default(monkeypatch, resend) -> None:
    _settings(monkeypatch)
    send_email("delivered@resend.dev", "S", "<p>h</p>", "t")
    assert "reply_to" not in resend.calls[0]["json"]


def test_redirect_sends_to_one_address_and_names_the_recipient(monkeypatch, resend) -> None:
    _settings(monkeypatch, email_redirect_to="delivered@resend.dev")
    subject, html, text = templates.new_message("Asha Rao")
    send_email("asha.rao.test@example.com", subject, html, text)
    sent = resend.calls[0]["json"]
    assert sent["to"] == ["delivered@resend.dev"]
    assert "asha.rao.test@example.com" in sent["html"]
    assert "asha.rao.test@example.com" in sent["text"]


def test_redirect_is_ignored_in_production(monkeypatch, resend) -> None:
    _settings(monkeypatch, environment="production", email_redirect_to="delivered@resend.dev")
    send_email("a@gmail.com", "S", "<p>h</p>", "t")
    assert resend.calls[0]["json"]["to"] == ["a@gmail.com"]


def test_rejected_email_raises_without_retry_hint(monkeypatch, resend) -> None:
    _settings(monkeypatch)
    resend.statuses = [422]
    with pytest.raises(EmailRejectedError):
        send_email("delivered@resend.dev", "S", "<p>h</p>", "t")


@pytest.mark.parametrize("status", [429, 500, 503])
def test_busy_resend_is_temporary(monkeypatch, resend, status: int) -> None:
    _settings(monkeypatch)
    resend.statuses = [status]
    with pytest.raises(EmailTemporaryError):
        send_email("delivered@resend.dev", "S", "<p>h</p>", "t")


def test_task_does_not_retry_a_4xx(monkeypatch, resend) -> None:
    _settings(monkeypatch)
    resend.statuses = [422]
    result = send_email_task.apply(
        args=("delivered@resend.dev", "S", "<p>h</p>", "t", "login_code"), task_id="task-422"
    )
    assert result.failed()
    assert isinstance(result.result, EmailRejectedError)
    assert len(resend.calls) == 1


def test_task_retries_5xx_with_the_same_idempotency_key(monkeypatch, resend) -> None:
    _settings(monkeypatch)
    resend.statuses = [503, 429, 200]
    result = send_email_task.apply(
        args=("delivered@resend.dev", "S", "<p>h</p>", "t", "appointment_booked"),
        task_id="task-abc",
    )
    assert result.successful(), result.result
    assert len(resend.calls) == 3
    keys = {c["headers"]["Idempotency-Key"] for c in resend.calls}
    assert keys == {"appointment_booked/task-abc"}


def test_task_retries_network_errors(monkeypatch) -> None:
    _settings(monkeypatch)
    calls = []

    def flaky(url, **kwargs):
        calls.append(kwargs["headers"]["Idempotency-Key"])
        if len(calls) == 1:
            raise httpx.ConnectError("down", request=httpx.Request("POST", url))
        return httpx.Response(200, json={"id": "msg-1"}, request=httpx.Request("POST", url))

    monkeypatch.setattr(email_module.httpx, "post", flaky)
    result = send_email_task.apply(
        args=("delivered@resend.dev", "S", "<p>h</p>", "t", "login_code"), task_id="task-net"
    )
    assert result.successful()
    assert calls == ["login_code/task-net", "login_code/task-net"]


def test_idempotency_key_is_stable_per_task() -> None:
    assert idempotency_key("login_code", "t-1") == idempotency_key("login_code", "t-1")
    assert idempotency_key("login_code", "t-1") != idempotency_key("login_code", "t-2")
    assert idempotency_key("login_code", None) is None


# Templates ------------------------------------------------------------------------------


def test_login_code_puts_the_code_in_subject_and_body() -> None:
    subject, html, text = templates.login_code("482915", 10)
    assert subject == "482915 is your Carely sign-in code"
    assert "482915" in html and "482915" in text
    assert "10 minutes" in html and "10 minutes" in text
    assert "ignore this email" in text


def test_every_template_renders_a_full_email() -> None:
    from app.scripts.email_preview import SAMPLES

    for name, render in SAMPLES.items():
        subject, html, text = render()
        assert subject[:1].isupper() or subject[:1].isdigit(), name
        assert html.startswith("<!DOCTYPE html>"), name
        assert email_module.REDIRECT_MARKER in html, name
        assert "Carely · Carely Hospital" in html and "Carely · Carely Hospital" in text, name
        for external in ("<img", "<link", "@import", "url("):  # no images or web fonts
            assert external not in html, (name, external)


def test_appointment_shows_doctor_date_and_visit_type() -> None:
    subject, html, text = templates.appointment_booked(
        "Dr Rohan Mehta", "Thu 18 Dec, 10:30 am", "video"
    )
    assert subject == "Booked: Dr Rohan Mehta, Thu 18 Dec, 10:30 am"
    assert "Thursday 18 December, 10:30 am" in html
    assert "Video call" in html and "Video call" in text


def test_user_text_is_escaped() -> None:
    _, html, text = templates.doctor_rejected("Dr <b>X</b>", "Bad <script>alert(1)</script>")
    assert "<script>" not in html and "&lt;script&gt;" in html
    assert "> Bad <script>alert(1)</script>" in text  # plain text stays readable


HEALTH_WORDS = ["diagnos", "symptom", "medicine", "prescri", "result", "sugar", "pain", "dose"]


def test_message_and_alert_emails_carry_no_health_details() -> None:
    # They can't be given any: the only input is who wrote, or what kind of alert.
    assert list(inspect.signature(templates.new_message).parameters) == ["sender"]
    assert list(inspect.signature(templates.patient_alert).parameters) == ["kind"]
    for subject, html, text in [
        templates.new_message("Asha Rao"),
        templates.patient_alert("emergency"),
        templates.patient_alert("asked_doctor"),
    ]:
        body = f"{subject}\n{html}\n{text}".lower()
        for word in HEALTH_WORDS:
            assert word not in body, word
