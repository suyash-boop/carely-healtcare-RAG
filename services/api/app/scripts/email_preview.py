"""Render every email with sample data, and optionally send one of each for real.

    python -m app.scripts.email_preview                 # write HTML + text files
    python -m app.scripts.email_preview --out some/dir
    python -m app.scripts.email_preview --send delivered@resend.dev

Files go to services/api/.email-previews/ (git-ignored). Open index.html there to see
every email at desktop and phone width.

--send goes straight through Resend (not the worker) and prints each message id. Use
Resend's test inboxes (delivered@resend.dev) unless you own the address.
"""

import argparse
import sys
import time
import uuid
from collections.abc import Callable
from html import escape
from pathlib import Path

from app.core.config import get_settings
from app.modules.notifications import templates
from app.modules.notifications.email import is_reserved_address, send_email

DEFAULT_OUT = Path(__file__).resolve().parents[2] / ".email-previews"

SAMPLES: dict[str, Callable[[], tuple[str, str, str]]] = {
    "login_code": lambda: templates.login_code("482915", 10),
    "appointment_booked": lambda: templates.appointment_booked(
        "Dr Rohan Mehta", "Thu 18 Dec, 10:30 am", "in_person"
    ),
    "appointment_booked_video": lambda: templates.appointment_booked(
        "Dr Rohan Mehta", "Fri 19 Dec, 4:15 pm", "video"
    ),
    "appointment_rescheduled": lambda: templates.appointment_rescheduled(
        "Dr Rohan Mehta", "Mon 22 Dec, 11:00 am", "in_person"
    ),
    "appointment_cancelled": lambda: templates.appointment_cancelled(
        "Dr Rohan Mehta", "Thu 18 Dec, 10:30 am", "in_person"
    ),
    "appointment_reminder": lambda: templates.appointment_reminder(
        "Dr Rohan Mehta", "Thu 18 Dec, 10:30 am", "in_person"
    ),
    "appointment_reminder_video": lambda: templates.appointment_reminder(
        "Dr Rohan Mehta", "Fri 19 Dec, 4:15 pm", "video"
    ),
    "doctor_approved": lambda: templates.doctor_approved("Dr Rohan Mehta"),
    "doctor_rejected": lambda: templates.doctor_rejected(
        "Dr Rohan Mehta",
        "The registration number doesn't match the State Medical Council record. "
        "Please check it and upload a clearer photo of your certificate.",
    ),
    "visit_summary": lambda: templates.visit_summary("Dr Rohan Mehta", 2, 1),
    "new_message": lambda: templates.new_message("Asha Rao"),
    "patient_alert": lambda: templates.patient_alert("asked_doctor"),
    "patient_alert_emergency": lambda: templates.patient_alert("emergency"),
}

# One real send per email kind (the variants above are for looking at, not sending).
SEND_KINDS = [
    "login_code",
    "appointment_booked",
    "appointment_rescheduled",
    "appointment_cancelled",
    "appointment_reminder",
    "doctor_approved",
    "doctor_rejected",
    "visit_summary",
    "new_message",
    "patient_alert_emergency",
]


def _index(names: list[str], subjects: dict[str, str]) -> str:
    cards = "".join(
        f'<section><h2>{escape(n)}</h2><p class="s">{escape(subjects[n])} · '
        f'<a href="{n}.html">open</a> · <a href="{n}.txt">text</a></p>'
        f'<div class="row"><iframe src="{n}.html" width="680" height="760"></iframe>'
        f'<iframe src="{n}.html" width="375" height="760"></iframe></div></section>'
        for n in names
    )
    return (
        "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Carely emails</title>"
        "<style>body{font-family:system-ui,sans-serif;margin:32px;background:#fafafa}"
        "section{margin:0 0 48px}h2{font-size:16px;margin:0 0 4px}"
        ".s{color:#666;font-size:13px;margin:0 0 12px}.row{display:flex;gap:24px;"
        "align-items:flex-start}iframe{border:1px solid #ddd;background:#fff}</style>"
        f"</head><body><h1>Carely emails</h1>{cards}</body></html>"
    )


def write_previews(out: Path) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    subjects = {}
    written = []
    for name, render in SAMPLES.items():
        subject, html, text = render()
        subjects[name] = subject
        (out / f"{name}.html").write_text(html, encoding="utf-8")
        (out / f"{name}.txt").write_text(f"Subject: {subject}\n\n{text}", encoding="utf-8")
        written.append(out / f"{name}.html")
    (out / "index.html").write_text(_index(list(SAMPLES), subjects), encoding="utf-8")
    return written


def send_all(to: str) -> int:
    settings = get_settings()
    if not settings.resend_api_key:
        print("RESEND_API_KEY is not set: nothing would be sent.", file=sys.stderr)
        return 1
    if is_reserved_address(to):
        print(f"{to} is at a reserved domain and would never be sent.", file=sys.stderr)
        return 1
    if settings.email_redirect_to:
        print(f"Note: EMAIL_REDIRECT_TO is set, so these go to {settings.email_redirect_to}.")
    failures = 0
    for kind in SEND_KINDS:
        subject, html, text = SAMPLES[kind]()
        try:
            message_id = send_email(
                to,
                subject,
                html,
                text,
                kind=kind.removesuffix("_emergency"),
                idempotency_key=f"preview-{kind}/{uuid.uuid4()}",
            )
            print(f"{kind:<26} sent  id={message_id}")
        except Exception as exc:  # report every kind, then fail at the end
            failures += 1
            print(f"{kind:<26} FAILED {exc}", file=sys.stderr)
        time.sleep(0.6)  # Resend's default limit is a few requests a second
    return 1 if failures else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="output folder")
    parser.add_argument("--send", metavar="ADDRESS", help="also send one of each, for real")
    args = parser.parse_args()

    written = write_previews(args.out)
    print(f"Wrote {len(written)} emails to {args.out} (open index.html)")
    if args.send:
        return send_all(args.send)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
