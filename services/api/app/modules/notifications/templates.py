"""Email copy. Each function returns (subject, html, text)."""

from html import escape

_WRAP = (
    '<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;'
    'padding:32px 24px;color:#0E1320">{body}'
    '<p style="color:#6B7384;font-size:12px;margin-top:32px">Healthcare Assistant</p></div>'
)
_H1 = '<h1 style="font-size:22px;margin:0 0 12px">{}</h1>'
_CODE = '<p style="font-size:36px;letter-spacing:8px;font-weight:700;margin:16px 0">{}</p>'


def login_code(code: str, minutes: int) -> tuple[str, str, str]:
    subject = f"Your sign-in code: {code}"
    expiry = f"It expires in {minutes} minutes."
    ignore = "If you didn't ask for it, you can ignore this email."
    html = _WRAP.format(
        body=_H1.format("Your sign-in code") + _CODE.format(code) + f"<p>{expiry} {ignore}</p>"
    )
    text = f"Your sign-in code is {code}. {expiry}\n{ignore}"
    return subject, html, text


_VISIT_TYPE = {"in_person": "In person", "video": "Video call"}


def appointment_booked(doctor: str, when: str, visit_type: str) -> tuple[str, str, str]:
    subject = f"Booked: {doctor}, {when}"
    kind = _VISIT_TYPE.get(visit_type, visit_type)
    line = f"Your visit with {escape(doctor)} is on {when} ({kind.lower()})."
    change = "You can reschedule or cancel it in the app."
    html = _WRAP.format(body=_H1.format("Your visit is booked") + f"<p>{line}</p><p>{change}</p>")
    text = f"Your visit with {doctor} is on {when} ({kind.lower()}).\n{change}"
    return subject, html, text


def appointment_rescheduled(doctor: str, when: str) -> tuple[str, str, str]:
    subject = f"Moved: {doctor}, now {when}"
    line = f"Your visit with {escape(doctor)} is now on {when}."
    html = _WRAP.format(body=_H1.format("Your visit has moved") + f"<p>{line}</p>")
    text = f"Your visit with {doctor} is now on {when}."
    return subject, html, text


def appointment_cancelled(doctor: str, when: str) -> tuple[str, str, str]:
    subject = f"Cancelled: {doctor}, {when}"
    line = f"Your visit with {escape(doctor)} on {when} is cancelled."
    rebook = "You can book a new time in the app whenever you're ready."
    html = _WRAP.format(
        body=_H1.format("Your visit is cancelled") + f"<p>{line}</p><p>{rebook}</p>"
    )
    text = f"Your visit with {doctor} on {when} is cancelled.\n{rebook}"
    return subject, html, text


def appointment_reminder(doctor: str, when: str) -> tuple[str, str, str]:
    subject = f"Tomorrow: {doctor}, {when}"
    line = f"A reminder that you're seeing {escape(doctor)} on {when}."
    change = "Can't make it? Reschedule or cancel in the app so someone else can have the slot."
    html = _WRAP.format(body=_H1.format("See you soon") + f"<p>{line}</p><p>{change}</p>")
    text = f"A reminder that you're seeing {doctor} on {when}.\n{change}"
    return subject, html, text


def doctor_approved(name: str) -> tuple[str, str, str]:
    subject = "Your doctor account is approved"
    line = "Your registration has been checked. Open the app to see your patient queue."
    html = _WRAP.format(body=_H1.format(f"You're verified, {escape(name)}") + f"<p>{line}</p>")
    text = f"You're verified, {name}. {line}"
    return subject, html, text


def doctor_rejected(name: str, reason: str) -> tuple[str, str, str]:
    subject = "We couldn't verify your doctor account"
    heading = f"We couldn't verify your account yet, {escape(name)}"
    next_step = "Open the app to update your details and send them again."
    html = _WRAP.format(body=_H1.format(heading) + f"<p>{escape(reason)}</p><p>{next_step}</p>")
    text = f"We couldn't verify your account yet, {name}.\n{reason}\n{next_step}"
    return subject, html, text


def visit_summary(doctor: str, medicines: int, tests: int) -> tuple[str, str, str]:
    # No clinical details by email: the summary itself is only in the app.
    subject = f"Your visit summary from {doctor}"
    parts = []
    if medicines:
        parts.append(f"{medicines} medicine{'s' if medicines != 1 else ''} prescribed")
    if tests:
        parts.append(f"{tests} test{'s' if tests != 1 else ''} ordered")
    extra = f" ({', '.join(parts)})" if parts else ""
    line = f"{escape(doctor)} has finished your visit notes{extra}."
    see = "Open the app to see your advice, medicines and tests."
    html = _WRAP.format(
        body=_H1.format("Your visit summary is ready") + f"<p>{line}</p><p>{see}</p>"
    )
    text = f"{doctor} has finished your visit notes{extra}.\n{see}"
    return subject, html, text


def new_message(sender: str) -> tuple[str, str, str]:
    # No message text in the email: health details stay in the app.
    subject = f"New message from {sender}"
    line = f"{escape(sender)} sent you a message. Open the app to read and reply."
    html = _WRAP.format(body=_H1.format("You have a new message") + f"<p>{line}</p>")
    text = f"{sender} sent you a message. Open the app to read and reply."
    return subject, html, text


def patient_alert(kind: str) -> tuple[str, str, str]:
    subject = (
        "A patient's chat needs you" if kind != "emergency" else "Emergency in a patient's chat"
    )
    line = (
        "The care assistant flagged a possible emergency in a patient's chat."
        if kind == "emergency"
        else "A patient asked the care assistant to speak to you."
    )
    rest = "Open the copilot tab in the app to see it."
    html = _WRAP.format(body=_H1.format(escape(subject)) + f"<p>{line}</p><p>{rest}</p>")
    return subject, html, f"{line} {rest}"
