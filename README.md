# Carely

A multi-agent RAG framework for personalized, reliable healthcare assistance, with hospital
management: appointments, patient records and a doctor console. One React Native app serves
patients and doctors; a FastAPI backend runs the hospital modules and the AI agents.

- [TECH_STACK.md](TECH_STACK.md): what we use and why
- [ARCHITECTURE.md](ARCHITECTURE.md): how the pieces fit, the agents, the UI design system, onboarding
- [ROADMAP.md](ROADMAP.md): the build phases

## Repository layout

```
apps/mobile        Expo (React Native) app for patients and doctors
services/api       FastAPI modular monolith (hospital modules, AI endpoints)
services/worker    Celery worker and beat launcher (tasks live in services/api/app/modules/*/tasks.py)
packages/agents    LangGraph agents (Phase 6)
infra/             Caddy config
scripts/           Repo scripts (API client generation)
```

## Prerequisites

- Docker Desktop
- Node.js 22+ and pnpm 10 (`npm install -g pnpm`)
- Python 3.13 and [uv](https://docs.astral.sh/uv/) (`pip install uv`)
- The Expo Go app on your phone, or an Android emulator / iOS simulator

## First run

```bash
cp .env.example .env          # adjust if you like; defaults work locally
pnpm install                  # app dependencies
uv sync --all-packages        # Python dependencies (for tests, lint and client generation)
pnpm infra:up                 # Postgres, Redis, storage, API, worker, beat, Caddy
pnpm mobile                   # Expo dev server; scan the QR code with Expo Go
```

The API applies database migrations on start. Check it at:

- http://localhost:8080/health (through Caddy, the address the app uses)
- http://localhost:8000/docs (interactive API docs)
- http://localhost:9001 (storage console)

On a phone, the app calls the API on your computer's LAN IP at port 8080 automatically. If your
setup differs, set `EXPO_PUBLIC_API_URL` (for example in `apps/mobile/.env`).

## Everyday commands

| Command | What it does |
|---|---|
| `pnpm infra:up` / `pnpm infra:down` | Start or stop the backend stack |
| `pnpm infra:logs` | Follow API, worker and beat logs |
| `pnpm api:test` | Run the API tests |
| `pnpm api:lint` | Lint and format-check the Python code |
| `pnpm api:seed` | Load sample data: four approved doctors with weekday hours, a pharmacy catalogue of 37 generic medicines, an admin account (`lab.admin@example.com`), and 76 sample knowledge-base documents (hospital pages, medicine leaflets and everyday-symptom guides) with 124 evaluation questions (ingesting them calls Voyage) |
| `pnpm gen:api` | Regenerate the app's typed API client after changing the API |
| `pnpm mobile` / `pnpm mobile:web` | Run the app (device or browser) |
| `pnpm mobile:typecheck` / `pnpm mobile:lint` / `pnpm mobile:test` | Check and test the app's code |

The app's development start screen links to the **design system** screen (`/design`), which shows every UI component for review on a real device.

## Signing in during development

- Sign in with any email. The API returns the 6-digit code in development only, and the app shows it as **Development code: … Tap to fill**; it is also written to the worker log. Set `RESEND_API_KEY` to send real emails; addresses at reserved domains such as example.com are never sent to, and `EMAIL_REDIRECT_TO` sends every email to one inbox while developing.
- Preview every email: `uv run python -m app.scripts.email_preview` (from services/api) writes them to `services/api/.email-previews/`; open `index.html`. Add `--send delivered@resend.dev` to send one of each through Resend.
- Make an admin (admins approve doctors): `docker compose exec api python -m app.scripts.create_admin you@example.com`, then sign in with that email.
- Admin review is API-only for now: `GET /admin/doctors?status=pending`, `POST /admin/doctors/{id}/approve` or `/reject` (see http://localhost:8000/docs).
- Google sign-in: the API side is ready (set `GOOGLE_CLIENT_IDS`); the app button needs Google OAuth client IDs and a development build. See `apps/mobile/src/features/auth/google.ts`.

## Appointments

- Free times come from each doctor's weekly hours (set in doctor onboarding), shown in the hospital's timezone: `HOSPITAL_TIMEZONE`, default `Asia/Kolkata`. `HOSPITAL_NAME` is the clinic name the seed data uses.
- Patients can book from 30 minutes ahead (`BOOKING_MIN_NOTICE_MINUTES`) up to 60 days ahead (`BOOKING_MAX_DAYS_AHEAD`).
- Celery beat runs the reminder job every 5 minutes. It emails each visit once, when it's within 24 hours. A visit booked less than a day ahead gets only the confirmation.

## Doctor side and clinical records

- Sign in as a sample doctor (for example `rohan.mehta@example.com`) to see the queue, patients and schedule. A doctor can open a patient's records only once the patient has booked with them, and only after the doctor is verified.
- Start a visit from the patient screen on the day it's booked. Notes save when you leave a field. **Notes** stay with the care team; the **diagnosis**, **advice**, vitals, prescription and tests are shown to the patient once you finish the visit, and they get an email (with no clinical details) saying the summary is ready.
- Signed prescriptions join the patient's medicine list, so the home dose tracker includes them until their last day.
- Lab results: the sample lab account (`lab.admin@example.com`) enters them with `GET /admin/lab/orders` and `POST /admin/lab/orders/{id}/result`. They wait in the ordering doctor's queue (high or low ones under **Urgent**) until marked as seen. A doctor can also type in a result from a report the patient brought.
- Medicine photos: `POST /admin/pharmacy/medicines/{id}/images` (admin). Until a medicine has a photo, the app draws its pack (blister strip, bottle, inhaler and so on) in the medicine's colour.

## Knowledge base and search

- Set `VOYAGE_API_KEY` in `.env` (Voyage AI gives each account 200 million free tokens for embeddings and for reranking). Without it, an offline stand-in embedder runs so everything still works, but search quality isn't meaningful and there's no reranking. Tests always use the stand-in.
- **Rate limits:** until a payment method is added in the Voyage dashboard, an account is limited to 3 requests and 10,000 tokens a minute. The client waits these out, so seeding and evaluation runs take several minutes rather than failing. Adding a payment method lifts the limits; the free tokens still apply.
- Sign in as `lab.admin@example.com` to manage it in the app: **Library** (upload PDF, Markdown or text files to a collection; watch them become searchable), **Try a search** (see the passages a question finds, and why), and **Search quality** (run the evaluation sets).
- Search: `POST /knowledge/search`. Everyone sees the hospital, medicine and guideline collections. A patient's uploaded reports are searchable only by that patient and the doctors they've booked with; their text is redacted (names, phone numbers, addresses, ID numbers) before it's stored or sent to Voyage. Admins see counts for patient documents, never their contents.
- The sample documents in `services/api/app/modules/knowledge/samples/` are original and **not clinically reviewed**. Replace them with the hospital's own approved material before real use.

## Care assistant

- Needs `ANTHROPIC_API_KEY` in `.env`. If the API says the key "is not scoped to a workspace", also add `ANTHROPIC_WORKSPACE_ID` (the workspace's ID from console.anthropic.com), or make a key inside a workspace. Restart the API afterwards: `docker compose up -d api worker`.
- **Claude costs money** (there's no free tier): roughly a third of a US cent to two cents per reply. The assistant stops for the day once estimated spending reaches `CLAUDE_DAILY_BUDGET_USD` (default 1.0). Admins see today's spending under **Search quality**; you can also set a spend limit in the Anthropic console.
- Models: Haiku 5.5 sorts each message; Sonnet 5.5 writes the answer and a second Sonnet 5.5 call checks every sentence against the sources. Emergencies are caught by fixed rules before any model sees the message.
- Patients can attach up to three photos to a question (a medicine strip, a prescription, a report). The router, writer and checker all see them; each photo is a source cited as [P1], and the assistant won't diagnose from a photo of the body. Photos are stored privately and shown through short-lived links. A photo adds roughly 1 US cent to an answer.
- Each reply is saved with its sources, the checker's verdicts, token usage and an append-only audit entry (`audit_events`, protected by a database trigger).
- Tests never call Claude: they use a scripted stand-in. The admin **Run answer check** button does call Claude, and asks before it spends.

## Voice and languages

- Needs `SARVAM_API_KEY` in `.env` (from dashboard.sarvam.ai). Without it the mic and **Listen** buttons are hidden and everything else works. Restart the API afterwards: `docker compose up -d api worker`.
- **Sarvam usage is counted.** The app estimates the cost of every call (speech to text about ₹0.49 a minute, read-aloud about ₹3 per 1,000 characters, translation about ₹2 per 1,000 characters) and stops calling Sarvam once the total reaches `SARVAM_CREDIT_LIMIT_INR`. Set it a little below the credit you have. Read-aloud audio is stored after the first play, so replays cost nothing.
- The assistant answers in the language the patient writes or speaks: English, Hindi, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi or Odia. Hindi typed in Roman letters ("mujhe bukhar hai") counts as Hindi. Search always runs in English.
- Emergency rules also understand Hindi (Devanagari and Roman letters). Messages in other Indian scripts are also checked through a quick English translation before any model sees them.
- App text: patient screens are in English and Hindi (Settings, then **App language**; the phone's language until a patient picks one). Doctor and admin screens are English only. Text lives in `apps/mobile/src/lib/i18n/locales/`; the Hindi files must have every English key, which TypeScript checks.
- Tests never call Sarvam: speech, read-aloud and translation are faked, even when `.env` has a key.

## Doctor copilot and messages

- Uses the same `ANTHROPIC_API_KEY`. Its spending has its own daily cap, `COPILOT_DAILY_BUDGET_USD` (default 2.0), separate from the patients' assistant; admins see both under **Search quality**.
- **Patient summary** (patient screen): Sonnet 5.5 writes a cited summary of the records (Opus 5.5 when the history is long), then a checker reads every point against the records and removes what they don't back up. It's reused until the records change. Roughly 1 to 2 US cents.
- **Prescription check** (before signing): Claude reads the patient's allergies, medicines, conditions and results plus the hospital's drug documents, and lists serious and caution warnings with their sources. Signing past a serious warning needs an explicit "Sign anyway", which is recorded on the prescription. The simple allergy name match from Phase 4 still runs underneath.
- **Drafts** the doctor edits: visit write-ups (diagnosis, advice for the patient, clinical summary), shift handovers, and replies to patients' messages. Nothing is sent or saved without the doctor.
- **Messages**: patients can message any doctor they've booked with; doctors their patients. The list refreshes every few seconds (no push notifications yet).
- **Alerts**: emergencies, questions the assistant couldn't answer, and requests to talk to a doctor go to the doctor the patient last saw (or has booked) and show in their queue.
- The copilot only works for patients who allowed AI use of their records (the same switch as the care assistant, now in Settings too).
- Tests never call Claude: the copilot is faked like the assistant.

## Adding a database change

1. Add or change models in a module's `models.py`, and import that module in `services/api/app/models.py`.
2. Generate a migration: `docker compose exec api alembic revision --autogenerate -m "describe the change"`.
3. Review the file in `services/api/migrations/versions/`, then restart the API (it migrates on start).

## Before a release

- `docker compose exec api python -m app.scripts.release_gate --search` checks emergency detection and search quality (add `--answers 30` to also check 30 answers end to end; that calls Claude and costs about 30 US cents).
- Deploying to a server: see [DEPLOY.md](DEPLOY.md).

