<div align="center">

<img src=".github/assets/banner.webp" alt="Carely: healthcare answers you can check. Three app screens: a cited answer, the patient home and a doctor's view of a patient." width="100%">

<br>

![React Native](https://img.shields.io/badge/React_Native-Expo_58-6A4BF0?logo=react&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.13-059669?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-3D6FE8?logo=postgresql&logoColor=white)
![LangGraph](https://img.shields.io/badge/Agents-LangGraph-1F2433)
![Claude](https://img.shields.io/badge/LLM-Claude-D97757?logo=anthropic&logoColor=white)

[How it works](#how-an-answer-is-made) &nbsp;|&nbsp; [Features](#what-each-person-gets) &nbsp;|&nbsp; [Run it yourself](#run-it-yourself) &nbsp;|&nbsp; [Documentation](#documentation)

</div>

## What is Carely?

Carely is a hospital app with an AI care assistant built in. Patients book visits, keep their health records and message their doctors. When they have a question, they ask the assistant.

General chatbots answer health questions from memory, so you can't tell a fact from a guess. **Carely's assistant answers only from documents the hospital has approved and the patient's own records.** Every fact carries a number you can tap to read the source. If the documents don't cover the question, it says so and offers to book a doctor.

> [!IMPORTANT]
> Carely is a student project, not a medical device. Its sample health documents have not been reviewed by clinicians. Don't use it for real medical decisions.

## See it in action

<table>
<tr>
<td align="center" valign="top" width="25%"><img src=".github/assets/sources.webp" alt="A sheet showing the hospital document behind an answer" width="200"><br><b>Shows its sources</b><br>Tap a number to read the passage behind a fact</td>
<td align="center" valign="top" width="25%"><img src=".github/assets/personal.webp" alt="An answer about fever medicine that warns about the patient's penicillin allergy" width="200"><br><b>Knows the patient</b><br>Steers clear of a recorded penicillin allergy</td>
<td align="center" valign="top" width="25%"><img src=".github/assets/abstain.webp" alt="The assistant saying it can't answer reliably and offering to book a doctor" width="200"><br><b>Says when it can't</b><br>No reliable source means no answer</td>
<td align="center" valign="top" width="25%"><img src=".github/assets/emergency.webp" alt="A red emergency screen with first steps and an ambulance call button" width="200"><br><b>Reacts to emergencies</b><br>Fixed rules run before any AI model</td>
</tr>
<tr>
<td align="center" valign="top"><img src=".github/assets/hindi.webp" alt="A question and a cited answer in Hindi" width="200"><br><b>Speaks your language</b><br>English, Hindi and 9 more, typed or spoken</td>
<td align="center" valign="top"><img src=".github/assets/photo.webp" alt="A photo of a medicine strip and the assistant's answer about it" width="200"><br><b>Reads photos</b><br>Medicine strips, prescriptions and reports</td>
<td align="center" valign="top"><img src=".github/assets/chart.webp" alt="A doctor's view of a patient with allergy warning and AI summary" width="200"><br><b>Briefs the doctor</b><br>A cited summary of the patient's records</td>
<td align="center" valign="top"><img src=".github/assets/library.webp" alt="The admin knowledge base with its document collections" width="200"><br><b>Learns from documents</b><br>Upload a PDF and it becomes searchable</td>
</tr>
</table>

*All people and records in these screenshots are made up.*

## How an answer is made

Several agents share the work, and each has one job. One writes the answer, and a different one checks every sentence of it.

```mermaid
flowchart TD
    Q([Patient asks a question]) --> G{Safety rules:<br/>an emergency?}
    G -- yes --> E[Emergency screen<br/>and an alert to the doctor]
    G -- no --> R[Router agent<br/>works out what is needed]
    R -- booking --> B[Finds a doctor and a time<br/>the patient confirms]
    R -- health question --> S[Retriever<br/>searches documents and patient records]
    S -- nothing relevant --> N[Says it can't answer<br/>offers a doctor]
    S --> A[Answer agent<br/>writes only from those sources]
    A --> V{Verifier agent:<br/>is every sentence backed up?}
    V -- yes --> O([Answer with sources])
    V -- fix it --> A
    V -- still not backed up --> N

    classDef ai fill:#EFEBFF,stroke:#6A4BF0,color:#1F2433
    classDef stop fill:#FDECEF,stroke:#BE2846,color:#1F2433
    classDef good fill:#E5F6EE,stroke:#1D8C5A,color:#1F2433
    class R,A,V ai
    class E,N stop
    class O good
```

The search step combines meaning (vectors in pgvector) with exact words (PostgreSQL full-text search), then a reranking model puts the best passages first.

### How well does it do?

Results from the project's own test sets, run on 12 December 2026 against the sample documents:

| What was tested | Result |
|---|---|
| The right document is ranked first | 124 of 124 questions |
| Emergencies caught by the fixed rules | 45 of 45, with no false alarms in 18 everyday questions |
| Questions answered from start to finish | 27 of 30 |
| Average time to a checked answer | 5.6 seconds |
| Average cost of an answer | about 1 US cent |

These sets are small and were written for this project, so treat them as regression tests, not proof of clinical safety.

## What each person gets

<table>
<tr>
<td align="center" width="33%"><img src=".github/assets/home.webp" alt="Patient home with health overview" width="220"><br><b>Patients</b></td>
<td align="center" width="33%"><img src=".github/assets/queue.webp" alt="Doctor's queue with alerts from patient chats" width="220"><br><b>Doctors</b></td>
<td align="center" width="33%"><img src=".github/assets/quality.webp" alt="Admin screen with search quality and AI spending" width="220"><br><b>Admins</b></td>
</tr>
<tr>
<td valign="top">

- Book, move and cancel visits
- Medicines, prescriptions, lab results and reports in one place
- Heart rate, sleep, sugar and dose tracking
- Care assistant by text, voice or photo
- Messages with their doctors
- Patient screens in English and Hindi

</td>
<td valign="top">

- Day queue and weekly schedule
- Visit notes, vitals, lab orders and prescriptions
- AI summary of a patient's history
- Allergy and interaction check before signing
- Drafts for notes, replies and handovers, sent only after the doctor approves
- Alerts when a patient's chat needs a human

</td>
<td valign="top">

- Review doctor registrations and certificates
- Upload and manage the assistant's documents
- See which passages a question finds
- Measure search and answer quality
- Watch AI spending against a daily limit

</td>
</tr>
</table>

## Architecture

```mermaid
flowchart LR
    App["Mobile and web app<br/>React Native, Expo"] -->|HTTPS| Caddy[Caddy]
    Caddy --> API["FastAPI backend<br/>hospital modules and agents"]
    API --> PG[("PostgreSQL<br/>records and pgvector")]
    API --> RD[("Redis<br/>jobs and limits")]
    API --> FS[("RustFS<br/>private files")]
    RD --> W["Celery workers<br/>documents, email, reminders"]
    W --> PG
    API --> C["Claude<br/>agents and copilot"]
    API --> V["Voyage AI<br/>embeddings and reranking"]
    API --> SV["Sarvam AI<br/>speech and translation"]
    W --> RS["Resend<br/>email"]
```

| Layer | Built with |
|---|---|
| App | Expo 58, React Native, TypeScript, Expo Router, NativeWind, Reanimated, TanStack Query, Zustand |
| Backend | Python 3.13, FastAPI, SQLAlchemy 2, Alembic, Celery |
| Agents | LangGraph with Claude: Haiku 5.5 routes, Sonnet 5.5 writes and verifies, Opus 5.5 summarises long histories |
| Search | pgvector, PostgreSQL full-text search, Voyage AI embeddings and reranking |
| Voice | Sarvam AI for speech to text, read-aloud and translation |
| Data and files | PostgreSQL, Redis, RustFS (S3-compatible) |

### Privacy and safety

- **Row-level security in the database** keeps each patient's records apart, even if application code has a bug.
- **Doctors see a patient's records only after that patient books with them.**
- **Names, phone numbers and ID numbers are removed** from uploaded reports before they are indexed.
- **AI use of records is the patient's choice**, and can be switched off in Settings.
- **Every answer is logged** with its sources and the verifier's verdicts, in an audit log that can't be edited.

## Run it yourself

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), Node.js 22 or newer, and pnpm 10 (`npm install -g pnpm@10`).

```bash
git clone https://github.com/suyash-boop/carely-healtcare-RAG.git
cd carely-healtcare-RAG
cp .env.example .env     # the defaults work as they are
pnpm install
pnpm infra:up            # database, API and workers; the first build takes a few minutes
pnpm api:seed            # sample doctors, medicines and health documents
pnpm mobile:web          # opens the app in your browser
```

To use your phone instead, run `pnpm mobile` and scan the QR code with Expo Go. Your phone and computer must be on the same Wi-Fi.

**Signing in:** there are no passwords. Enter an email, and in development the app shows you the 6-digit code.

| To try | Sign in with |
|---|---|
| A patient | Any new email address |
| A doctor | `rohan.mehta@example.com` |
| An admin | `lab.admin@example.com` |

### API keys

Booking, records and messages work without any keys. Add these to `.env` to switch on the AI features:

| Key | Turns on | Cost |
|---|---|---|
| `ANTHROPIC_API_KEY` | Care assistant and doctor copilot | Paid. Stops at a daily limit you set, $1 for patients by default |
| `VOYAGE_API_KEY` | Good search results. Without it a basic stand-in is used | Free allowance |
| `SARVAM_API_KEY` | Voice and Indian languages | Paid. Stops at a limit you set |
| `RESEND_API_KEY` | Real emails. Without it they are written to the log | Free allowance |

After changing `.env`, run `docker compose up -d api worker`.

## Project layout

```
apps/mobile         The app: patient, doctor and admin screens
services/api        FastAPI backend, one folder per hospital module
services/worker     Background jobs
packages/agents     Agent prompts and emergency rules
infra               Caddy, Docker and database backups
```

## Tests

```bash
uv sync --all-packages                      # once; needs Python 3.13 and uv
pnpm api:test && pnpm api:lint              # backend
pnpm mobile:test && pnpm mobile:typecheck   # app
```

The backend tests need the database from `pnpm infra:up`. No test calls a paid AI service. End-to-end phone flows are in [`apps/mobile/.maestro`](apps/mobile/.maestro/README.md).

## Documentation

| Document | What's inside |
|---|---|
| [DEVELOPMENT.md](DEVELOPMENT.md) | Commands, settings and how each feature behaves |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System design, agents, security and UI |
| [TECH_STACK.md](TECH_STACK.md) | What was planned, and why |
| [DEPLOY.md](DEPLOY.md) | Putting it on a server, backups and updates |
| [ROADMAP.md](ROADMAP.md) | The build, phase by phase |

## Not done yet

- Google sign-in needs OAuth client IDs before its button appears
- Video visits can be booked, but the call itself isn't built in
- Messages refresh every few seconds; there are no push notifications
- Doctor and admin screens are in English only

## Credits

Photos of medicines and conditions come from Wikimedia Commons, under the licences shown next to each picture in the app.
