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
