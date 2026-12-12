"""Email copy and layout. Each public function returns (subject, html, text).

One shared layout for every email: table-based with inline styles (Gmail, Outlook and
Apple Mail all render it), at most 600px wide, system fonts, no images or web fonts, and
a dark-mode palette for clients that support it. Colours come from the app's palette
(apps/mobile/src/theme/palette.js). Blue is the only accent; red appears only for an
emergency alert, as in the app.

Privacy: new_message and patient_alert never carry health details, and the visit summary
carries counts only. Everything clinical stays in the app.
"""

import re
from dataclasses import dataclass
from html import escape

from app.core.config import get_settings
from app.modules.notifications.email import REDIRECT_MARKER

# Palette (light). Dark-mode overrides live in _STYLE.
INK = "#0E1320"
INK_SOFT = "#2A3142"
SUBTLE = "#6B7384"
LINE = "#E3E6EC"
CANVAS = "#F3F6F5"
SURFACE = "#FFFFFF"
TILE = "#F4F5F7"
ACCENT = "#2459C2"  # blue-deep: white text on it passes WCAG AA
URGENT = "#B32A3C"

FONT = (
    "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif"
)
MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace"

_STYLE = f"""
:root {{ color-scheme: light dark; supported-color-schemes: light dark; }}
body {{ margin:0; padding:0; }}
a {{ color:{ACCENT}; }}
@media only screen and (max-width:620px) {{
  .pad {{ padding:28px 22px !important; }}
  .outer {{ padding:24px 12px !important; }}
  .code {{ font-size:28px !important; letter-spacing:6px !important; }}
}}
@media (prefers-color-scheme: dark) {{
  .bg {{ background-color:#0B0F17 !important; }}
  .card {{ background-color:#131925 !important; border-color:#262E3D !important; }}
  .tile {{ background-color:#1A2130 !important; border-color:#2C3546 !important; }}
  .rule {{ border-color:#262E3D !important; }}
  .ink {{ color:#F1F3F7 !important; }}
  .soft {{ color:#C5CBD6 !important; }}
  .subtle {{ color:#8E96A6 !important; }}
  .accent {{ color:#8DB2FF !important; }}
  .btn {{ background-color:#3D7EF0 !important; }}
  .quote {{ border-color:#3A4457 !important; }}
  .urgent {{ color:#FF8593 !important; }}
}}
[data-ogsc] .ink {{ color:#F1F3F7 !important; }}
[data-ogsc] .soft {{ color:#C5CBD6 !important; }}
[data-ogsc] .subtle {{ color:#8E96A6 !important; }}
[data-ogsc] .accent {{ color:#8DB2FF !important; }}
"""

# Mail clients show this after the subject in the inbox list. The filler stops them from
# pulling body text in after it.
_PREHEADER_FILLER = "&#847;&zwnj;&nbsp;" * 60


@dataclass
class Block:
    html: str
    text: str


# Building blocks ----------------------------------------------------------------------


def _heading(content: str) -> Block:
    return Block(
        f'<h1 class="ink" style="margin:0 0 12px;font-family:{FONT};font-size:22px;'
        f'line-height:30px;font-weight:600;letter-spacing:-0.2px;color:{INK}">'
        f"{escape(content)}</h1>",
        content,
    )


def _para(content: str, *, muted: bool = False) -> Block:
    cls, color, size = ("subtle", SUBTLE, 14) if muted else ("soft", INK_SOFT, 15)
    return Block(
        f'<p class="{cls}" style="margin:0 0 16px;font-family:{FONT};font-size:{size}px;'
        f'line-height:24px;color:{color}">{escape(content)}</p>',
        content,
    )


def _status(label: str, *, urgent: bool = False) -> Block:
    color, cls = (URGENT, "urgent") if urgent else (SUBTLE, "subtle")
    return Block(
        f'<p class="{cls}" style="margin:0 0 8px;font-family:{FONT};font-size:13px;'
        f'line-height:20px;font-weight:600;color:{color}">{escape(label)}</p>',
        label,
    )


def _code(code: str) -> Block:
    return Block(
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" '
        'style="margin:8px 0 24px"><tr>'
        f'<td class="tile code ink" style="background-color:{TILE};border:1px solid {LINE};'
        f"border-radius:10px;padding:14px 22px;font-family:{MONO};font-size:32px;"
        f"line-height:40px;font-weight:600;letter-spacing:8px;color:{INK};"
        "font-variant-numeric:tabular-nums;-webkit-user-select:all;user-select:all;"
        f'white-space:nowrap">{escape(code)}</td></tr></table>',
        f"    {code}",
    )


def _button(label: str, path: str) -> Block:
    url = get_settings().app_url.rstrip("/") + path
    return Block(
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" '
        'style="margin:8px 0 8px"><tr>'
        f'<td class="btn" bgcolor="{ACCENT}" style="border-radius:8px;'
        f'background-color:{ACCENT}">'
        f'<a href="{escape(url)}" target="_blank" style="display:inline-block;'
        f"padding:12px 20px;font-family:{FONT};font-size:15px;line-height:20px;"
        f'font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px">'
        f"{escape(label)}</a></td></tr></table>",
        f"{label}: {url}",
    )


def _quote(content: str) -> Block:
    body = "<br>".join(escape(line) for line in content.strip().splitlines())
    return Block(
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        'border="0" style="margin:4px 0 20px"><tr>'
        f'<td class="quote soft" style="border-left:3px solid {LINE};padding:2px 0 2px 16px;'
        f'font-family:{FONT};font-size:15px;line-height:24px;color:{INK_SOFT}">{body}</td>'
        "</tr></table>",
        "\n".join(f"> {line}" for line in content.strip().splitlines()),
    )


def _rows(rows: list[tuple[str, str]]) -> Block:
    """A compact label / value list between hairlines."""
    cells = []
    for i, (label, value) in enumerate(rows):
        top = "" if i == 0 else f"border-top:1px solid {LINE};"
        cells.append(
            f'<tr><td class="subtle rule" style="{top}padding:12px 16px 12px 0;'
            f"font-family:{FONT};font-size:14px;line-height:20px;color:{SUBTLE};"
            f'white-space:nowrap" width="45%">{escape(label)}</td>'
            f'<td class="ink rule" style="{top}padding:12px 0;font-family:{FONT};'
            f'font-size:14px;line-height:20px;font-weight:600;color:{INK}">'
            f"{escape(value)}</td></tr>"
        )
    width = max(len(label) for label, _ in rows) + 2
    return Block(
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'border="0" class="rule" style="margin:4px 0 24px;border-top:1px solid {LINE};'
        f'border-bottom:1px solid {LINE}">{"".join(cells)}</table>',
        "\n".join(f"{label + ':':<{width}}{value}" for label, value in rows),
    )


def _checklist(heading: str, items: list[str]) -> Block:
    rows = "".join(
        '<tr><td valign="top" width="18" style="padding:9px 0 0;width:18px">'
        f'<div class="tile" style="width:6px;height:6px;border-radius:3px;'
        f'background-color:{SUBTLE};font-size:0;line-height:0">&nbsp;</div></td>'
        f'<td class="soft" style="padding:0 0 6px;font-family:{FONT};font-size:15px;'
        f'line-height:24px;color:{INK_SOFT}">{escape(item)}</td></tr>'
        for item in items
    )
    return Block(
        f'<p class="ink" style="margin:0 0 6px;font-family:{FONT};font-size:15px;'
        f'line-height:24px;font-weight:600;color:{INK}">{escape(heading)}</p>'
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" '
        f'style="margin:0 0 18px">{rows}</table>',
        heading + "\n" + "\n".join(f"- {item}" for item in items),
    )


# Appointments ---------------------------------------------------------------------------

_VISIT_TYPE = {"in_person": "In person", "video": "Video call"}
_WHEN = re.compile(r"^(?P<wd>[A-Za-z]{3}) (?P<day>\d{1,2}) (?P<mon>[A-Za-z]{3}), (?P<time>.+)$")
_WEEKDAYS = {
    "Mon": "Monday",
    "Tue": "Tuesday",
    "Wed": "Wednesday",
    "Thu": "Thursday",
    "Fri": "Friday",
    "Sat": "Saturday",
    "Sun": "Sunday",
}
_MONTHS = {
    "Jan": "January",
    "Feb": "February",
    "Mar": "March",
    "Apr": "April",
    "May": "May",
    "Jun": "June",
    "Jul": "July",
    "Aug": "August",
    "Sep": "September",
    "Oct": "October",
    "Nov": "November",
    "Dec": "December",
}


def _cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def _where(visit_type: str | None) -> str:
    if visit_type == "video":
        return "Video call in the Carely app"
    if visit_type == "in_person":
        return f"In person at {get_settings().hospital_name}"
    return get_settings().hospital_name


def _visit(doctor: str, when: str, visit_type: str | None, *, cancelled: bool = False) -> Block:
    """A calendar tile beside the doctor, the date and time, and where."""
    m = _WHEN.match(when)
    where = _where(visit_type)
    rows = [("Doctor", _cap(doctor)), ("When", when), ("Visit", where)]
    if m is None:  # not the usual "Thu 12 Dec, 10:30 am": plain rows still work
        return _rows(rows)
    long_date = f"{_WEEKDAYS.get(m['wd'], m['wd'])} {m['day']} {_MONTHS.get(m['mon'], m['mon'])}"
    month_color, month_cls = (SUBTLE, "subtle") if cancelled else (ACCENT, "accent")
    status = "Cancelled" if cancelled else where
    html = (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'border="0" class="rule" style="margin:8px 0 24px;border:1px solid {LINE};'
        'border-radius:10px"><tr>'
        '<td width="80" valign="top" style="width:80px;padding:16px 0 16px 16px">'
        '<table role="presentation" width="64" cellpadding="0" cellspacing="0" border="0" '
        f'class="tile" style="width:64px;border:1px solid {LINE};border-radius:8px;'
        f'background-color:{TILE}">'
        f'<tr><td align="center" class="{month_cls}" style="padding:7px 0 0;'
        f"font-family:{FONT};font-size:12px;line-height:14px;font-weight:600;"
        f'color:{month_color}">{escape(m["mon"])}</td></tr>'
        f'<tr><td align="center" class="ink" style="font-family:{FONT};font-size:24px;'
        f'line-height:30px;font-weight:600;color:{INK}">{escape(m["day"])}</td></tr>'
        f'<tr><td align="center" class="subtle" style="padding:0 0 7px;font-family:{FONT};'
        f'font-size:12px;line-height:14px;color:{SUBTLE}">{escape(m["wd"])}</td></tr>'
        "</table></td>"
        '<td valign="middle" style="padding:16px 20px 16px 16px">'
        f'<p class="ink" style="margin:0;font-family:{FONT};font-size:16px;line-height:24px;'
        f'font-weight:600;color:{INK}">{escape(_cap(doctor))}</p>'
        f'<p class="soft" style="margin:2px 0 0;font-family:{FONT};font-size:14px;'
        f'line-height:22px;color:{INK_SOFT}">'
        f"{escape(long_date)}, {escape(m['time'])}</p>"
        f'<p class="subtle" style="margin:2px 0 0;font-family:{FONT};font-size:14px;'
        f'line-height:22px;color:{SUBTLE}">{escape(status)}</p>'
        "</td></tr></table>"
    )
    if cancelled:
        rows.append(("Status", "Cancelled"))
    return Block(html, _rows(rows).text)


# Layout ---------------------------------------------------------------------------------

_REASON_ACCOUNT = "You received this because a sign-in to Carely was requested with this address."
_REASON_DOCTOR = "You received this because you applied for a doctor account on Carely."
_REASON_PATIENT = "You received this because you have an account with Carely."


def _reason_visit() -> str:
    return f"You received this because you have a visit booked at {get_settings().hospital_name}."


def _wordmark() -> str:
    return (
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
        '<td valign="middle" width="20" style="width:20px">'
        '<table role="presentation" width="20" cellpadding="0" cellspacing="0" border="0">'
        f'<tr><td bgcolor="{ACCENT}" style="width:20px;height:20px;background-color:{ACCENT};'
        'border-radius:6px;padding:0" align="center" valign="middle">'
        '<div style="width:6px;height:6px;margin:0 auto;border-radius:3px;'
        'background-color:#FFFFFF;font-size:0;line-height:0">&nbsp;</div>'
        "</td></tr></table></td>"
        f'<td valign="middle" class="ink" style="padding-left:9px;font-family:{FONT};'
        f'font-size:18px;line-height:24px;font-weight:700;letter-spacing:-0.3px;color:{INK}">'
        "Carely</td></tr></table>"
    )


def _footer_lines(reason: str, preference: str | None) -> list[str]:
    lines = [f"Carely · {get_settings().hospital_name}", reason]
    if preference:
        lines.append(preference)
    return lines


def _render(
    subject: str,
    preheader: str,
    blocks: list[Block],
    *,
    reason: str,
    preference: str | None = None,
) -> tuple[str, str, str]:
    footer = _footer_lines(reason, preference)
    footer_html = "".join(
        f'<p class="subtle" style="margin:0 0 4px;font-family:{FONT};font-size:12px;'
        f'line-height:18px;color:{SUBTLE}">{escape(line)}</p>'
        for line in footer
    )
    body = "".join(b.html for b in blocks)
    html = (
        "<!DOCTYPE html>"
        '<html lang="en" xmlns="http://www.w3.org/1999/xhtml" '
        'xmlns:o="urn:schemas-microsoft-com:office:office"><head>'
        '<meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<meta name="x-apple-disable-message-reformatting">'
        '<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">'
        '<meta name="color-scheme" content="light dark">'
        '<meta name="supported-color-schemes" content="light dark">'
        f"<title>{escape(subject)}</title>"
        "<!--[if mso]><noscript><xml><o:OfficeDocumentSettings>"
        "<o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>"
        "<![endif]-->"
        f"<style>{_STYLE}</style></head>"
        f'<body class="bg" style="margin:0;padding:0;width:100%;background-color:{CANVAS};'
        '-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%">'
        '<div style="display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;'
        f'font-size:1px;line-height:1px;opacity:0;color:{CANVAS}">'
        f"{escape(preheader)}{_PREHEADER_FILLER}</div>"
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        f'class="bg" bgcolor="{CANVAS}" style="background-color:{CANVAS}"><tr>'
        '<td align="center" class="outer" style="padding:40px 16px">'
        '<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" '
        'border="0"><tr><td><![endif]-->'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        'style="max-width:600px;width:100%">'
        f'<tr><td align="left" style="padding:0 4px 20px">{_wordmark()}</td></tr>'
        f'<tr><td align="left" class="card pad" bgcolor="{SURFACE}" '
        f'style="background-color:{SURFACE};border:1px solid {LINE};border-radius:12px;'
        f'padding:40px 44px;text-align:left">{REDIRECT_MARKER}{body}</td></tr>'
        f'<tr><td align="left" style="padding:24px 4px 0;text-align:left">{footer_html}</td></tr>'
        "</table>"
        "<!--[if mso]></td></tr></table><![endif]-->"
        "</td></tr></table></body></html>"
    )
    text = "\n\n".join(b.text for b in blocks) + "\n\n--\n" + "\n".join(footer) + "\n"
    return subject, html, text


# Emails ---------------------------------------------------------------------------------


def login_code(code: str, minutes: int) -> tuple[str, str, str]:
    expiry = f"It expires in {minutes} minutes."
    return _render(
        f"{code} is your Carely sign-in code",
        f"Enter it in Carely to sign in. {expiry}",
        [
            _heading("Your sign-in code"),
            _para("Enter this code in Carely to sign in."),
            _code(code),
            _para(f"{expiry} Carely staff will never ask you for it."),
            _para("If you didn't request this code, you can ignore this email.", muted=True),
        ],
        reason=_REASON_ACCOUNT,
    )


def appointment_booked(doctor: str, when: str, visit_type: str) -> tuple[str, str, str]:
    kind = _VISIT_TYPE.get(visit_type, visit_type).lower()
    return _render(
        f"Booked: {doctor}, {when}",
        f"Your {kind} visit with {doctor} is on {when}.",
        [
            _heading("Your visit is booked"),
            _para("Here are the details. You can reschedule or cancel in the app."),
            _visit(doctor, when, visit_type),
            _button("View visit", "/patient/visits"),
        ],
        reason=_reason_visit(),
    )


def appointment_rescheduled(
    doctor: str, when: str, visit_type: str | None = None
) -> tuple[str, str, str]:
    return _render(
        f"Moved: {doctor}, now {when}",
        f"Your visit with {doctor} is now on {when}.",
        [
            _heading("Your visit has moved"),
            _para("Here's the new time. You can change it again or cancel in the app."),
            _visit(doctor, when, visit_type),
            _button("View visit", "/patient/visits"),
        ],
        reason=_reason_visit(),
    )


def appointment_cancelled(
    doctor: str, when: str, visit_type: str | None = None
) -> tuple[str, str, str]:
    return _render(
        f"Cancelled: {doctor}, {when}",
        f"Your visit with {doctor} on {when} is cancelled.",
        [
            _heading("Your visit is cancelled"),
            _para(f"Your visit with {doctor} has been cancelled."),
            _visit(doctor, when, visit_type, cancelled=True),
            _para("If you'd still like to be seen, you can book a new time in the app."),
            _button("Book a visit", "/visits/book"),
        ],
        reason=(
            f"You received this because you had a visit booked at {get_settings().hospital_name}."
        ),
    )


def appointment_reminder(
    doctor: str, when: str, visit_type: str | None = None
) -> tuple[str, str, str]:
    if visit_type == "video":
        bring = [
            "Join from Visits in the app a few minutes before your time.",
            "Find a quiet spot with a good connection.",
            "Keep recent reports and the medicines you take nearby.",
        ]
        preheader = "Join from the app a few minutes early."
    else:
        bring = [
            "Bring a photo ID and any recent reports or prescriptions.",
            "Bring the medicines you take, or a list of them.",
            "Arrive 10 minutes early to check in at reception.",
        ]
        preheader = "Bring a photo ID and recent reports, and arrive 10 minutes early."
    return _render(
        f"Reminder: {doctor}, {when}",
        preheader,
        [
            _heading("Your visit is coming up"),
            _visit(doctor, when, visit_type),
            _checklist("Before your visit", bring),
            _para("Can't make it? Reschedule or cancel in the app so someone else can have it."),
            _button("View visit", "/patient/visits"),
        ],
        reason=_reason_visit(),
        preference="You can turn off visit reminders in Settings.",
    )


def doctor_approved(name: str) -> tuple[str, str, str]:
    return _render(
        "Your doctor account is approved",
        "Your registration is verified. Your queue and schedule are ready.",
        [
            _heading("Your account is approved"),
            _para(f"Hi {name}, we've checked your registration and verified your account."),
            _para("Your patient queue, schedule and messages are ready in the app."),
            _button("Open your queue", "/doctor/queue"),
        ],
        reason=_REASON_DOCTOR,
    )


def doctor_rejected(name: str, reason: str) -> tuple[str, str, str]:
    return _render(
        "We couldn't verify your doctor account",
        "The reviewer left a note on what to change.",
        [
            _heading("We couldn't verify your account yet"),
            _para(
                f"Hi {name}, we reviewed your registration and couldn't approve it. "
                "The reviewer's note:"
            ),
            _quote(reason),
            _para(
                "Update your details in the app and send them again. "
                "We'll email you once they've been reviewed."
            ),
            _button("Update your details", "/"),
        ],
        reason=_REASON_DOCTOR,
    )


def _count(n: int) -> str:
    return str(n) if n else "None"


def visit_summary(doctor: str, medicines: int, tests: int) -> tuple[str, str, str]:
    # Counts only: the summary itself (advice, medicines, tests) stays in the app.
    blocks = [
        _heading("Your visit summary is ready"),
        _para(f"{doctor} has finished the notes from your visit."),
    ]
    if medicines or tests:
        blocks.append(
            _rows(
                [
                    ("Medicines prescribed", _count(medicines)),
                    ("Tests ordered", _count(tests)),
                ]
            )
        )
    blocks += [
        _para(
            "Your advice, medicines and tests are in Records in the app. "
            "We keep them out of email so they stay private."
        ),
        _button("View summary", "/patient/records"),
    ]
    return _render(
        f"Your visit summary from {doctor}",
        f"{doctor} has finished the notes from your visit.",
        blocks,
        reason=f"You received this because you had a visit at {get_settings().hospital_name}.",
    )


def new_message(sender: str) -> tuple[str, str, str]:
    # Only who wrote: the message itself stays in the app.
    return _render(
        f"New message from {sender}",
        "Open Carely to read and reply.",
        [
            _heading("You have a new message"),
            _para(f"{sender} sent you a message in Carely. Open the app to read and reply."),
            _para("For your privacy, messages are only shown in the app.", muted=True),
            _button("Open messages", "/messages"),
        ],
        reason=_REASON_PATIENT,
        preference="You can turn off message emails in Settings.",
    )


def patient_alert(kind: str) -> tuple[str, str, str]:
    # No patient name and no chat content: the alert itself stays in the app.
    emergency = kind == "emergency"
    subject = "Emergency in a patient's chat" if emergency else "A patient's chat needs you"
    line = (
        "The care assistant flagged a possible emergency in a patient's chat."
        if emergency
        else "A patient asked the care assistant to speak to you."
    )
    blocks = [_status("Emergency", urgent=True)] if emergency else []
    blocks += [
        _heading(subject),
        _para(line),
        _para("The details are in the copilot tab, not in this email.", muted=True),
        _button("Open copilot", "/doctor/copilot"),
    ]
    return _render(
        subject,
        "Open the copilot tab in Carely to see it.",
        blocks,
        reason=(f"You received this because you're a doctor at {get_settings().hospital_name}."),
        preference="You can turn off alert emails in Settings.",
    )
