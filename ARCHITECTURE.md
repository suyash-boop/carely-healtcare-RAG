# System Architecture

Companion to [TECH_STACK.md](TECH_STACK.md). The database schema is designed module by module as the project is built.

---

## 1. Overview

```mermaid
flowchart TB
    App[Mobile app, Expo<br/>patients and doctors]
    Google[Google Sign-In]
    Caddy[Caddy<br/>TLS]

    subgraph API["FastAPI modular monolith"]
        Auth[Identity<br/>Google token check, email codes, JWT]
        Mods[HMS modules<br/>patients, appointments, clinical<br/>billing, pharmacy, staff]
        AI[AI module<br/>chat, ingestion, evals]
        Agents[LangGraph agents<br/>packages/agents]
        WS[SSE and WebSocket hub]
    end

    Worker[Celery worker + beat<br/>reminders, ingestion, emails]

    PG[(PostgreSQL 16<br/>+ pgvector)]
    Redis[(Redis<br/>cache, broker, pub/sub)]
    Storage[(S3 storage<br/>RustFS locally)]

    Claude[Claude API]
    Voyage[Voyage AI<br/>embed + rerank]
    Resend[Resend<br/>email]
    LF[Langfuse<br/>traces]

    App -->|Google ID token| Google
    App -->|HTTPS + Bearer JWT| Caddy --> API
    AI --> Agents
    Agents -->|tools call services<br/>as the requesting user| Mods
    API --> PG & Redis & Storage
    Worker --> PG & Redis & Storage
    API -->|enqueue| Redis --> Worker
    Agents --> Claude & Voyage
    Worker --> Voyage & Resend
    Agents -.-> LF
```

**Request path:** the app signs in with Google (or an emailed one-time code), sends the result to FastAPI, and gets back a short-lived access token and a rotating refresh token, kept in the phone's secure storage. Every API call carries the access token; FastAPI checks it and the user's role on every request.

---
## 2. Services (Docker Compose)

| Service | Purpose |
|---|---|
| `caddy` | TLS termination for the API |
| `api` | FastAPI: REST, SSE chat, WebSockets |
| `worker` | Celery worker: ingestion, emails, reports |
| `beat` | Celery beat: scheduled jobs (reminders, no-show sweeps) |
| `postgres` | App data, vectors, LangGraph checkpoints |
| `redis` | Celery broker, cache, rate limits, pub/sub for live updates |
| `storage` | RustFS, S3-compatible: uploaded scans, lab reports, prescriptions, knowledge-base PDFs |
| `langfuse` | LLM tracing. Optional compose profile, because self-hosted Langfuse v3 also needs ClickHouse |

---

## 3. Backend: FastAPI modular monolith

### Modules

| Module | Owns |
|---|---|
| `identity` | Google ID-token check, email one-time codes, JWT issue and refresh, current-user context, roles, doctor verification status |
| `patients` | Registration, demographics, allergies, conditions, emergency contacts, consent |
| `staff` | Doctors, nurses, departments, specialties, working hours |
| `appointments` | Slots, booking, rescheduling, cancellation, check-in, OPD queue |
| `clinical` | Encounters, vitals, diagnoses, prescriptions, lab orders and results |
| `billing` | Invoices, payments recorded at the desk, insurance details |
| `pharmacy` | Medicine catalogue, stock, dispensing |
| `documents` | Uploads to object storage, metadata, virus/size checks |
| `notifications` | Email templates and sending through Resend (via worker) |
| `ai` | Chat sessions, knowledge-base admin, ingestion jobs, feedback, eval runs |
| `audit` | Append-only log of every read/write of patient data and every AI answer |

### Inside each module

```
modules/appointments/
  router.py       → HTTP endpoints, dependency-injected auth
  schemas.py      → Pydantic request/response models
  service.py      → business rules (the only layer agents may call)
  repository.py   → SQLAlchemy queries
  models.py       → ORM tables
  events.py       → domain events (e.g. AppointmentBooked)
  tasks.py        → Celery tasks this module owns
```

Modules talk to each other only through `service.py`. Domain events are dispatched after the transaction commits, so that, for example, `AppointmentBooked` queues a confirmation email and a 24-hour reminder.

### Real-time

- **Chat:** SSE stream from `POST /ai/chat`, read directly by the app.
- **Live updates** (OPD queue, new lab results, escalations): a FastAPI WebSocket subscribed to Redis pub/sub channels scoped per department and per user.

---

## 4. Multi-agent RAG layer

### Agent graph

```mermaid
flowchart LR
    In[User message] --> Guard[Input guard<br/>PHI redaction for logs<br/>emergency keyword rules]
    Guard -->|emergency| Esc[Escalation<br/>emergency UI + notify staff]
    Guard --> Router[Triage / Router<br/>Haiku 5.5]

    Router -->|medical question| Ctx[Patient Context agent]
    Router -->|medical question| KB[Medical Knowledge agent]
    Router -->|booking| Sched[Scheduling agent]
    Router -->|records| Ctx

    Ctx --> Synth[Answer synthesis<br/>Sonnet 5.5]
    KB --> Synth
    Synth --> Ver[Safety / Verifier]

    Ver -->|grounded| Out[Answer + citations]
    Ver -->|not grounded, retry once| Synth
    Ver -->|still not grounded| Abstain[Abstain + suggest a doctor]
    Ver -->|red flag| Esc

    Sched -->|proposes action| HITL[Confirm card<br/>user approves]
    HITL --> Book[appointments.service]
```

| Agent | Model | Job |
|---|---|---|
| Triage / Router | Haiku 5.5 | Classify intent and urgency; pick which agents run |
| Patient Context | Sonnet 5.5 | Read the patient's allergies, medications, conditions, recent encounters (only what the caller may see) |
| Medical Knowledge | Sonnet 5.5 | Hybrid retrieval over the knowledge base, returns passages with source IDs |
| Scheduling | Sonnet 5.5 | Find slots, propose bookings; never books without the user's confirmation |
| Safety / Verifier | Sonnet 5.5 | Checks every claim maps to a cited passage, checks drug–allergy conflicts against patient context, detects red flags |
| Clinical summary (staff only) | Opus 5.5 | Long-history summaries for doctors |

### Rules that make it reliable

1. **Agents act as the user.** Tools call module services with the requesting user's identity, so an agent can never see or change more than the person asking.
2. **No citation, no claim.** The verifier removes or rewrites any sentence it can't tie to a retrieved passage or patient record.
3. **Abstain rather than guess.** If grounding fails twice, the assistant says it can't answer reliably and offers to book a doctor.
4. **Emergencies bypass the LLM.** Deterministic rules catch red-flag phrases first (chest pain with breathlessness, stroke signs, suicidal intent and so on); the LLM is a second layer, not the only one.
5. **Human-in-the-loop for actions.** Booking, cancelling and anything that writes data pauses the graph (LangGraph interrupt) until the user confirms.
6. **Everything is traced and audited.** Each answer stores its sources, verifier verdict, model and latency, in both Langfuse and the `audit` table.

### RAG pipeline

**Ingestion (worker):** upload → object storage → parse (pdfminer for PDFs, headings from font size; Markdown headings) → Presidio redaction for patient documents → section-aware chunking (~450 tokens, with heading path, never crossing a heading) → Voyage embeddings (voyage-4, 1024 dimensions) → `pgvector` with an HNSW index, plus a generated full-text column.

**Knowledge collections:**

| Collection | Contents | Visibility |
|---|---|---|
| `guidelines` | Clinical guidelines, protocols | Everyone |
| `drugs` | Drug monographs, interactions | Everyone |
| `hospital` | SOPs, departments, visiting hours, pricing | Everyone |
| `patient_docs` | A patient's own reports and discharge summaries | That patient and their care team, via row-level security |

**Retrieval:** vector search + Postgres full-text search → reciprocal rank fusion → Voyage rerank → top passages with source IDs. LangGraph checkpoints live in Postgres, so conversations survive restarts and can be resumed.

### Evaluation

A fixed question set per collection (with expected sources) runs through Ragas / DeepEval for faithfulness, answer relevance and context precision, plus a red-flag test set that must reach 100% escalation. Runs are stored in the `ai` module and viewable in Langfuse.

---

## 5. Security and privacy

- **Roles** (patient, doctor, admin) are stored with the account; **permissions** are checked in FastAPI dependencies.
- **Doctors are verified before they see patient data.** A new doctor account stays pending until an admin checks the medical registration number.
- **Sign-in hardening:** one-time codes expire in 10 minutes, are single-use and rate-limited; refresh tokens rotate and are revoked on reuse.
- **Row-level security** in Postgres on patient data, as a second wall behind the API checks.
- **PHI never in logs:** Presidio redaction before anything reaches Langfuse or application logs.
- **Audit log** is append-only and records who viewed or changed which patient record, and every AI answer.
- **Consent:** patients opt in to AI use of their records; without consent, the Patient Context agent is skipped.
- TLS everywhere via Caddy; secrets via environment files outside the repo.

---

## 6. UI architecture

This section gets the most detail, because the UI is the main concern.

### 6.1 Who uses it and what they need

One React Native app serves both groups; the role chosen at sign-up decides which onboarding and which home screens they get.

| Side | Users | What the UI must do |
|---|---|---|
| **Patient** | Patients, often unwell, sometimes elderly | Feel premium, calm and friendly; make asking a question and booking one tap away |
| **Doctor** | Doctors between rounds and clinics, on their phones | Show who needs them first; get to the right patient fast; never let them confuse two patients |
### 6.2 Design direction: "soft clinical"

Bright, friendly and alive, the way modern health products feel, while keeping clinical meaning in every colour. The doctor console is a calm triage workspace; the patient app is soft, glassy and welcoming, with a care-assistant character.

**Shared tokens**

| Token | Value | Role |
|---|---|---|
| Canvas | `#E9EEF5` | App background (doctor console) |
| Surface | `#FFFFFF`, radius 20px, soft two-layer shadow | Cards |
| Ink | `#131A2B` | Text, dark buttons |
| Secondary | `#5E677A` | Supporting text |
| Clinic blue | `#3D7EF0` (gradient `#5B9BFF → #3D6FE8`) | Primary actions, selection, logo |
| AI violet | `#7C5CFA` (gradient `#A68CFF → #6A4BF0`), soft `#F1EDFF` | **Only** AI: sparkle icon, AI chips, copilot, assistant button |
| Mint | `#22B07D`, soft `#E3F6EC` | Done, verified, improving |

**Urgency chips** (reserved for clinical urgency): Urgent `#FDE7EA` / `#B32A3C`, Today `#FFF2DB` / `#8F5500`, This week `#E6EFFE` / `#2459C2`. Allergy and emergency use a red gradient `#F0606F → #D93A4E`.

**Patient app background:** a soft mesh of sky `#CFE3FF`, peach `#FFE3D3`, mint `#D8F5E7` and lilac `#E9E1FF` over `#F5F7FB`, with frosted-glass cards (`rgba(255,255,255,.64)`, 18px blur, white hairline border).

**Typography:** Inter, close to the iOS system font. Headings 600 with tight tracking (-0.04em at display sizes); body 15px; numbers 600 with small 500-weight units. Sentence case everywhere.

**Avatars:** initials on pastel gradient circles (peach, mint, lavender, sky, butter, pink), with a white ring.

**The care assistant:** an original character: a rounded bot with an iridescent rim (cyan, violet, pink), a dark glossy face with glowing cyan eyes, an antenna light and a heartbeat badge. It floats gently on the patient home and new-chat screens. For the app, it should become a rendered 3D asset.

**Icons:** a custom duotone set: glossy gradient glyphs on softly shaded circles for health metrics, and thin 1.8px custom line icons for navigation. No generic icon library.

**Provenance stays:** violet always means "the AI did this", and every AI answer carries a "Checked, N sources" chip and tappable citations.

**Motion:** the mascot's slow float and glow, press feedback on cards, sheet slide-ups (Reanimated). All off when the phone's reduce-motion setting is on.

### 6.3 Layouts

**Patient home** (built to match the reference): round menu, bell and avatar buttons; a "Care assistant" chip; a large two-line greeting; the floating assistant character; a white "Health overview" card with a thick semicircle gauge (soft lime fill, hatched remainder) and three metric tiles; a split pill navigation with a black home button and a raised lavender assistant button.

**Patient chat:** new-chat welcome with the character and suggested prompts; conversation with lavender user bubbles, glass assistant bubbles with source chips, an inline booking card; a rich input with attach, camera and voice. Emergency replaces everything with a red takeover.

**Doctor side (to be redesigned for phones):** the desktop prototypes, a triage queue and a patient chart with the violet Copilot panel, set the content and the look. On mobile, the queue becomes a scrolling list of patient cards with urgency tabs at the top, and the chart becomes a patient screen with a pinned allergy pill and a Copilot sheet that slides up.
### 6.4 AI chat: the reliability made visible

The chat is where "reliable" has to be visible, not just claimed.

| State | What the user sees |
|---|---|
| Streaming | Text arrives; a quiet "Checking sources…" line under it |
| Verified | Violet edge, numbered citation chips per sentence, "Checked against 4 sources". Tapping a chip opens the passage |
| Personalized | A small note naming what was used: "Using your allergy list and last visit (3 Dec)" |
| Abstained | "I can't answer this reliably from the sources I have." Then a button: **Book a doctor** |
| Action proposed | Confirm card: doctor, date, time, location, with **Confirm booking** / **Choose another time** |
| Emergency | Full-width red takeover: what to do now, **Call emergency** button, nearest emergency department. No chat until dismissed |

### 6.5 Screens by role

| Role | Screens |
|---|---|
| Patient | Sign up and onboarding, Home, Care assistant (AI chat), Book appointment, My visits, Reports, Medicines, Bills, Profile and consent |
| Doctor | Sign up and onboarding, Verification pending, Triage queue, Patient screen (timeline, vitals, labs, prescriptions), Write prescription, Order labs, Copilot, Schedule |
| Nurse, receptionist, admin | Later. For now admins verify doctors and manage the knowledge base through admin-only API endpoints |

### 6.6 App code structure

```
apps/mobile/
  app/                         Expo Router routes
    (auth)/                    welcome, sign-in (Google, email code), choose role
    (onboarding)/patient/      about you, body, history, allergies, medicines, lifestyle, emergency contact, consent
    (onboarding)/doctor/       about you, specialty, registration, practice, availability, verification pending
    (patient)/                 tabs: home, records, assistant, visits, settings
    (doctor)/                  tabs: queue, patients, copilot, schedule, settings
  components/
    ui/                        Button, Card, GlassCard, Chip, Sheet, TextField, Stepper (NativeWind)
    icons/                     custom duotone icon set (react-native-svg)
    health/                    Gauge, MetricTile, AllergyPill, UrgencyChip, PatientCard, QueueItem
    ai/                        CareMascot, ChatThread, CitationChip, VerifierBadge, ConfirmActionCard, EmergencyTakeover
  lib/
    api/                       typed client generated from FastAPI's OpenAPI (openapi-typescript + openapi-fetch)
    auth/                      Google Sign-In, email code flow, secure token storage, refresh
  theme/
    tokens.ts                  colours, gradients, type scale, radii, shadows
```

The API client is generated from FastAPI's OpenAPI schema, so a backend change that breaks the app shows up as a type error, not a runtime bug.

### 6.7 How the UI quality is checked

1. **Build directly in the app.** New screens use the design system's components and are reviewed as phone-size screenshots; the canvas prototype was only for setting the direction.
2. **Tokens and components first.** Built and reviewed on an in-app design screen before full screens are assembled.
3. **Screenshot review every milestone** on iPhone and Android simulators, small and large phones.
4. **Accessibility floor:** 4.5:1 text contrast, 44pt touch targets, screen-reader labels, Dynamic Type up to large sizes, reduce-motion respected.
5. **Maestro flows** for sign-up, onboarding, asking a question and booking, so later changes can't quietly break them.

---

## 7. Sign-up and onboarding

### Sign-up (everyone)

1. **Welcome:** continue with Google, or continue with email.
2. **Email path:** enter email, then a 6-digit code sent through Resend (valid 10 minutes, single use, rate-limited).
3. **Choose role:** "I'm a patient" or "I'm a doctor". This decides the onboarding flow and the home screens.

Progress is saved after every step, so people can leave and come back. Optional steps have a clear **Skip**.

### Patient onboarding (detailed)

| Step | Asks | Stored as (FHIR-aligned) |
|---|---|---|
| About you | First and last name, date of birth (age is computed), sex, preferred language | Patient |
| Your body | Height, weight, blood group (optional) | Observation |
| Health history | Past and current conditions (searchable chips), past surgeries, family history (optional) | Condition |
| Allergies | Medicines, foods, other; reaction and how severe (mild, moderate, severe or anaphylaxis) | AllergyIntolerance |
| Current medicines | Name, dose, how often (searchable) | MedicationStatement |
| Lifestyle | Smoking, alcohol, activity level (optional) | Observation |
| Emergency contact | Name, relationship, phone | Patient.contact |
| Consent | Use of records by the care assistant, privacy notice, terms | Consent |

Allergies and current medicines feed the Safety/Verifier agent from the first question, which is why they come before the consent step and are hard to skip.

### Doctor onboarding

| Step | Asks |
|---|---|
| About you | Full name, photo, gender (optional), languages spoken |
| Specialty | Specialty from a list (for example cardiology, endocrinology, general medicine), sub-specialty, qualifications, years of experience |
| Registration | Medical registration number and issuing council; a photo of the certificate |
| Practice | Hospital, department, consultation type (in person, video) |
| Availability | Weekly consultation hours and slot length, used by the Scheduling agent |
| Verification pending | The account can browse but cannot see patient data until an admin approves it; the doctor is emailed when approved |

Stored as Practitioner and PractitionerRole.