# Healthcare Assistant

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
| `pnpm api:seed` | Load sample data (as tables arrive) |
| `pnpm gen:api` | Regenerate the app's typed API client after changing the API |
| `pnpm mobile` / `pnpm mobile:web` | Run the app (device or browser) |
| `pnpm mobile:typecheck` / `pnpm mobile:lint` / `pnpm mobile:test` | Check and test the app's code |

The app's development start screen links to the **design system** screen (`/design`), which shows every UI component for review on a real device.

## Signing in during development

- Sign in with any email. The API returns the 6-digit code in development only, and the app shows it as **Development code: … Tap to fill**; it is also written to the worker log. Set `RESEND_API_KEY` to send real emails.
- Make an admin (admins approve doctors): `docker compose exec api python -m app.scripts.create_admin you@example.com`, then sign in with that email.
- Admin review is API-only for now: `GET /admin/doctors?status=pending`, `POST /admin/doctors/{id}/approve` or `/reject` (see http://localhost:8000/docs).
- Google sign-in: the API side is ready (set `GOOGLE_CLIENT_IDS`); the app button needs Google OAuth client IDs and a development build. See `apps/mobile/src/features/auth/google.ts`.

## Adding a database change

1. Add or change models in a module's `models.py`, and import that module in `services/api/app/models.py`.
2. Generate a migration: `docker compose exec api alembic revision --autogenerate -m "describe the change"`.
3. Review the file in `services/api/migrations/versions/`, then restart the API (it migrates on start).
