# Tech Stack (Final)

**Project:** A Multi-Agent RAG Framework for Personalized and Reliable Healthcare Assistance, with Hospital Management (appointments and patient management)

**Status:** Locked on 2026-12-10

---

## Mobile app (patients and doctors)

One React Native app. After sign-up, people choose **patient** or **doctor**; each gets its own onboarding flow and its own home screens.

| Layer | Choice |
|---|---|
| Framework | Expo (React Native) + Expo Router + TypeScript |
| Styling | NativeWind v4 (Tailwind classes in React Native) |
| Motion and gestures | Reanimated + Gesture Handler |
| Graphics | react-native-svg (custom icons, gauges), React Native Skia (gradients, glows), expo-blur (glass cards), expo-linear-gradient |
| Server state | TanStack Query |
| Client state | Zustand |
| Forms and validation | React Hook Form + Zod |
| Charts | Victory Native (Skia-based) |
| Calendar | react-native-calendars |
| AI chat streaming | Server-sent events from FastAPI (react-native-sse) |
| Sign-in | Google Sign-In (`@react-native-google-signin/google-signin`) and email one-time code |
| Token storage | expo-secure-store |
| API client | openapi-typescript + openapi-fetch, generated from FastAPI's OpenAPI schema |
| Typeface | Inter (close to the iOS system font) |
| Icons | Custom duotone icon set (react-native-svg), not a generic icon library |
| Builds | EAS Build |
## Backend (modular FastAPI monolith)

| Layer | Choice |
|---|---|
| API | FastAPI + Pydantic v2 |
| ORM and migrations | SQLAlchemy 2.0 + Alembic |
| Background jobs | Celery + Redis |
| Real-time | WebSockets / SSE |
| Auth | Built into FastAPI: verifies Google ID tokens, sends email one-time codes through Resend, issues short-lived access tokens and rotating refresh tokens; role-based access |
| Healthcare data model | FHIR R4-aligned schema (`fhir.resources`) |

**Roles:** Admin, Doctor, Nurse, Receptionist, Patient

**Modules:** Patients/EHR, Appointments, Doctors and Departments, Billing, Pharmacy and Inventory, AI

## Multi-agent RAG layer

| Concern | Choice |
|---|---|
| Orchestration | LangGraph (supervisor graph, checkpointing, human-in-the-loop) |
| LLMs | Claude: Sonnet 5.5 (reasoning agents), Haiku 5.5 (routing and classification), Opus 5.5 (complex clinical summaries) |
| Embeddings and reranking | Voyage AI |
| Vector store | pgvector in PostgreSQL, with hybrid search (vector + full-text) |
| Document parsing | pdfminer.six for PDFs (MIT licence) and Markdown/text now; Docling later if table-heavy PDFs need it |
| PII/PHI redaction | Microsoft Presidio |
| LLM tracing | Langfuse (self-hosted) |
| RAG evaluation | Ragas / DeepEval |

### Agents

1. **Triage/Router:** classifies intent (medical question, booking, records, emergency).
2. **Medical Knowledge:** RAG over clinical guidelines, drug data and hospital SOPs.
3. **Patient Context:** pulls the patient's history, allergies and medications (personalization).
4. **Scheduling:** books, reschedules and cancels through appointment API tools.
5. **Safety/Verifier:** checks that answers are grounded in cited sources, flags red-flag symptoms and escalates to a human (reliability).

## Voice (regional languages)

| Concern | Choice |
|---|---|
| Speech-to-text | Sarvam AI speech-to-text (Saarika): the mic button in the care assistant chat |
| Text-to-speech | Sarvam AI text-to-speech (Bulbul): the "read aloud" button on answers |
| Why Sarvam | Strong support for Indian languages and accents, including Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi, Odia and Indian English |
| How it's called | Through FastAPI only, so the API key never ships in the app. The app records audio and sends it to the API; the API returns the transcript, or the audio to play |
| Language | Taken from the patient's preferred language, set during onboarding |

Spoken questions go through the same agent pipeline as typed ones, including the emergency rules and the verifier.
## Data and storage

| Concern | Choice |
|---|---|
| Primary database | PostgreSQL 16 + pgvector, with row-level security on patient data |
| Cache and job broker | Redis |
| File storage | S3-compatible object storage: RustFS locally (MinIO no longer publishes free images), any S3 service in production. Scans, reports, prescriptions, medicine images |

## Notifications

| Channel | Choice |
|---|---|
| Email | Resend |

## Infrastructure and tooling

| Concern | Choice |
|---|---|
| Containers | Docker + Docker Compose (development and deployment) |
| Reverse proxy | Caddy (automatic TLS for the API) |
| Python tooling | uv |
| JS tooling | pnpm |
| Testing | pytest (backend), Jest + React Native Testing Library (app), Maestro (end-to-end on device) |

## Repo layout

```
apps/mobile       → Expo app (patients and doctors)
services/api      → FastAPI (HMS modules + agent endpoints)
services/worker   → Celery background jobs
packages/agents   → LangGraph graphs, tools, prompts
infra/            → docker-compose, Caddy config
```

## Left out of this project

- Kubernetes
- GitHub Actions CI
- Sentry
- OpenTelemetry + Grafana
- SMS/WhatsApp notifications (Twilio)
- Web app and web admin console (mobile only for now)
- Keycloak (replaced by sign-in built into FastAPI, because Google plus email one-time codes is simpler there)

## Assumptions to confirm

- Patient data may be sent to the Claude API (cloud LLM).
- Patients' voice recordings and answers read aloud may be sent to Sarvam AI.
- Which compliance rules apply (HIPAA, India's DPDP Act or GDPR) is not decided yet; this affects audit logging, consent and hosting region.
