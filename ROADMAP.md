# Build Roadmap

Companion to [TECH_STACK.md](TECH_STACK.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

**How each phase runs**

1. **Build in the app.** New screens are built directly in the app with the design system and reviewed as screenshots at phone size.
2. **Schema as we go.** Each phase adds only the database tables it needs (Alembic migrations), FHIR-aligned.
3. **Done means demoable.** Every phase ends with something you can run on a phone and try, plus tests for what it added.

Phases are in dependency order. Each builds on the ones before it.

---

## Phase 0: Foundations (done)

**Goal:** the app and the API run locally and talk to each other.

- Monorepo: `apps/mobile`, `services/api`, `services/worker`, `packages/agents`, `infra/`; git, pnpm and uv workspaces, linting and formatting.
- Docker Compose: Postgres 16 with pgvector, Redis, RustFS (S3-compatible storage), Caddy.
- FastAPI skeleton: settings, database session, Alembic, module layout (`router`, `schemas`, `service`, `repository`, `models`), error format, health endpoint.
- Celery worker and beat wired to Redis.
- Expo app skeleton: Expo Router, NativeWind, Inter, theme tokens, route groups for auth, onboarding, patient and doctor.
- Typed API client generated from FastAPI's OpenAPI schema.
- Seed command scaffold; sample data is added as its tables arrive (Phases 2 and 3).

**Done when:** `docker compose up` plus `pnpm start` shows the app on a phone, calling the API's health endpoint.

---

## Phase 1: Design system in code (done)

**Goal:** the look from the prototype exists as reusable React Native components.

- Tokens: colours, gradients, type scale, radii, shadows.
- Custom icon set (duotone metric icons, thin navigation icons) in react-native-svg.
- Care assistant character: the final asset (a rendered 3D image or an animated SVG) with its float animation.
- Components: Button, IconButton, GlassCard, Card, Chip, TextField, OTP input, Stepper, Sheet, Avatar, Gauge, MetricTile, pill tab bar.
- Background mesh gradient and frosted glass (expo-blur).
- An in-app design screen showing every component, for review.

**Done when:** the design screen matches the prototype on iPhone and Android, light mode, with reduce-motion respected.

---

## Phase 2: Sign-up, sign-in and onboarding (done)

**Goal:** patients and doctors can create accounts and complete their onboarding.

- **Design:** welcome, sign-in, email code, choose role, all patient onboarding steps, all doctor onboarding steps, verification pending.
- **Identity module:** Google ID-token check, email one-time codes through Resend (10-minute, single-use, rate-limited), access tokens and rotating refresh tokens, roles, secure token storage in the app.
- **Patient onboarding:** about you, body, health history, allergies, current medicines, lifestyle, emergency contact, consent. Progress saved after each step.
- **Doctor onboarding:** about you, specialty, registration and certificate upload, practice, availability, verification pending; admin-only endpoint to approve or reject.
- **Tables:** users, sessions and refresh tokens, one-time codes, patients, conditions, allergies, medication statements, observations, consents, emergency contacts, practitioners, practitioner roles, specialties, documents.

**Done when:** a new patient can sign up with Google or email and finish onboarding; a new doctor can sign up, reach "verification pending", and see the doctor home once approved.

---

## Phase 3: Appointments and the patient home (done)

**Goal:** patients can see their health at a glance and book, move and cancel visits.

- **Design:** visits list, booking flow (specialty, doctor, date, slot), visit details, reschedule and cancel.
- Doctor availability to bookable slots; booking, rescheduling, cancelling, with conflict checks.
- Patient home on real data: greeting, health overview gauge and metric tiles, next visit.
- Emails through Resend: booking confirmation, 24-hour reminder (Celery beat), changes.
- **Tables:** appointments, readings, dose logs.

**As built:** slots aren't stored. They're worked out from each doctor's weekly hours, minus booked visits, in the hospital's timezone (`HOSPITAL_TIMEZONE`). Two booked visits can't overlap for the same doctor or the same patient: PostgreSQL exclusion constraints enforce this even when two people confirm at the same moment. Patients log heart rate, sleep and blood sugar from the home tiles and tick off medicine doses from the gauge. Departments and a notifications table weren't needed yet: the doctor's department is a field, and emails go straight to the Celery queue.

**Done when:** a patient books a visit from the app, gets a confirmation email and a reminder, and can reschedule or cancel it.

---

## Phase 4: Doctor side and clinical records (done)

**Goal:** doctors can run their day from the app.

- **Design:** the doctor screens redesigned for phones: triage queue, patient screen, prescription writer, lab orders, schedule.
- Doctor queue: today's appointments and items needing a doctor, urgency tabs, "assigned to me".
- Patient screen: profile with pinned allergy pill, vitals, conditions, medicines, labs, timeline.
- Encounters and notes, vitals, prescriptions, lab orders and results.
- Pharmacy catalogue with medicine images (object storage), generic name, strength, form, prescription or over the counter.
- Patient side: medicines list, reports and uploaded documents, prescriptions.
- **Tables:** encounters, notes, vital signs, prescriptions, medication requests, lab orders, lab results, medicine catalogue, medicine images.

**Done when:** a doctor sees a booked patient in the queue, opens them, records vitals, writes a prescription, and the patient sees it in their app.

**As built:** a doctor sees a patient's records only after the patient books with them. Visit notes are fields on the encounter rather than a separate notes table: the private notes stay with the care team, and the diagnosis and advice reach the patient when the visit is finished. A prescription is created only by signing it, and each medicine also joins the patient's medicine list (with an end date) so the home dose tracker includes it. Lab tests come from a fixed list of 15 with typical adult ranges; results are flagged high or low against them. There's no lab staff role yet: an admin account enters results through the API, and those wait in the doctor's queue until marked as seen. "Assigned to me" is every item, since each item belongs to one doctor. Allergy warnings in the prescription writer match the allergy against the medicine's name and class; the full allergy and interaction check comes with the copilot in Phase 8. No real medicine photos are seeded: the app draws each pack until the pharmacy uploads a photo.

---

## Phase 5: Knowledge base and retrieval (RAG foundation) (done)

**Goal:** the hospital's knowledge is searchable with sources, and retrieval quality is measured.

- Admin endpoints and admin screens to upload guidelines, drug references and hospital documents.
- Ingestion worker: object storage, Docling parsing, section-aware chunking, Presidio redaction for patient documents, Voyage embeddings, pgvector.
- Hybrid retrieval: vector plus full-text search, rank fusion, Voyage rerank, results with source IDs.
- Patient documents searchable only by that patient and their care team (row-level security).
- Langfuse tracing; first evaluation question sets per collection.
- **Tables:** knowledge collections, source documents, chunks with embeddings, ingestion jobs, evaluation sets and runs.

**Done when:** uploading a guideline PDF makes it searchable within minutes, and retrieval scores are recorded for the evaluation set.

**As built:** four collections: hospital, medicines and guidelines for everyone, and patient documents for the patient and their care team. Patients' uploaded PDF reports are ingested automatically, redacted with Presidio (a small spaCy model, with medicine and test names allowed through) before storing or embedding; photos are marked unsupported until text recognition is added. PDFs are parsed with pdfminer.six (headings from font size) instead of Docling, which can be added later behind the same interface. Search fuses vector and keyword results with reciprocal rank fusion, then reranks the top 20 with Voyage rerank-3; without a key, an offline stand-in embedder keeps development and tests working. Evaluation scores where the answering document ranks four ways (meaning only, words only, fused, fused and reranked) so the value of each stage is visible. Patient-document access is enforced in the API queries; Postgres row-level security policies need a non-superuser database role and move to the Phase 9 security work. Langfuse tracing moves to Phase 6, where the language-model calls it traces begin; search responses report their own timings meanwhile. Admins manage the knowledge base in the app: library, search playground and quality screens. The sample library (76 documents: hospital pages, 31 medicine leaflets and 40 everyday-symptom and condition guides) is original and not clinically reviewed.

---

## Phase 6: Multi-agent care assistant (done)

**Goal:** patients can ask health questions and get personalized, cited, verified answers, and book through chat.

- LangGraph graph: input guard and emergency rules, Triage/Router (Haiku), Patient Context, Medical Knowledge, answer synthesis (Sonnet), Safety/Verifier, Scheduling with a confirm step.
- Rules: agents act as the user, no citation no claim, abstain rather than guess, emergencies bypass the LLM, actions wait for confirmation.
- Medicine product cards from the pharmacy catalogue, filtered by the verifier against allergies, medicines and conditions, tagged "prescription needed" or "over the counter".
- Streaming answers over SSE; chat UI with source cards, citation sheet, medicine cards, booking card, abstain and emergency screens.
- Every answer audited: sources, verifier verdict, model, latency. Langfuse tracing of each agent step and retrieval (moved here from Phase 5).
- Red-flag test set (must reach 100% escalation) and faithfulness evaluation.
- **Tables:** chat sessions, messages, answer sources, verifier results, feedback, audit events, LangGraph checkpoints.

**Done when:** the chat prototype works for real: a question gets a streamed answer with sources, a red-flag message triggers the emergency screen, and a booking made in chat appears in Visits.

**As built:** the graph is a LangGraph `StateGraph` in `services/api/app/modules/assistant/graph.py`; the red-flag rules, the red-flag test set and the prompts live in `packages/agents`. LangGraph checkpoints weren't needed: conversations are kept in our own tables, and a booking waits for confirmation as a stored proposal that only the patient's "Confirm booking" turns into a visit, through the same booking service as the app's screens. Patient context is read with plain code (no model) and only when the patient allowed it. The verifier checks every sentence; unsupported sentences are removed, an unsupported answer is rewritten once, and otherwise the assistant abstains and offers to book a doctor. Medicine cards come from the pharmacy catalogue and leave out anything matching an allergy, something already taken, or a verifier concern, saying why. A daily spending cap stops the assistant before costs run away. Faithfulness is measured by an admin "answer check" that runs the evaluation questions through the whole assistant (answered, cited the right document, passed the check first time, cost); Ragas/DeepEval-style judging can be added later. Medicine cards are only for medicines the verifier confirms the answer suggests taking, never ones it warns against. Tried with real Claude calls: a cited, checked answer takes about 8 seconds and about one US cent; a booking proposal costs a fraction of a cent; emergencies cost nothing. The red-flag set reaches 100% and is a test gate. Langfuse is still to come: every reply's sources, verdicts, models, tokens and timings are in our own tables meanwhile.

---

## Phase 7: Voice and regional languages (done)

**Goal:** patients can speak to the assistant and hear answers in their language.

- Sarvam speech-to-text for the mic button and text-to-speech for read aloud, called through FastAPI.
- Answers in the patient's preferred language; voice questions run through the same agents and safety rules.
- App text translated for the launch languages.

**Done when:** a patient asks a question by voice in Hindi (or another launch language) and hears a cited answer read back.

**As built:** Sarvam is called only through the API (`services/api/app/modules/voice/sarvam.py`): saaras:v4 for speech to text, bulbul:v3 for read-aloud and mayura:v1 for translation. Launch languages are English plus the 10 Indian languages Sarvam covers (Hindi, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Odia). The answer language comes from speech recognition for voice, from the script for typed Indian scripts, and from the router for romanised text; search always runs in English and the writer is told to answer in the patient's language, keeping citations and medicine names. Fixed messages and emergency steps are handwritten in English and Hindi; other languages are translated once by Sarvam and cached, falling back to English within a few seconds. The red-flag rules gained Hindi (Devanagari and romanised) patterns with their own test set, and messages in other scripts are also checked through an English translation, all before any model is called. Read-aloud audio is stored after the first play and served through a short-lived link, so replays cost nothing. The app records with expo-audio (up to 30 seconds), sends the question straight away and reads the answer back; every reply has a Listen button. Patient screens are in English and Hindi through i18next (doctor and admin screens stay English); TypeScript checks every Hindi key exists. A credit counter stops Sarvam calls at `SARVAM_CREDIT_LIMIT_INR`. Tried with real calls: Hindi speech was transcribed in about half a second (WebM from browsers and M4A from phones), a typed Hindi question got a cited Hindi answer, and reading that answer aloud took about 3 seconds after splitting it into pieces made in parallel; the whole session used about ₹4. Still to try: a live recording from a phone microphone. Known gaps: dates the server formats ("Mon 14 Dec") and server error messages are still English on Hindi screens.

---

## Phase 8: Doctor copilot (done)

**Goal:** the AI saves doctors time without acting on its own.

- Patient summary with citations (Opus for long histories).
- Prescription safety checks: allergy and interaction conflicts flagged before signing.
- AI escalations from patient chats appear in the doctor queue.
- Drafts for doctors to sign off: replies to patients, discharge summaries, shift handover.

**Done when:** a doctor opens a patient and sees a cited summary, writing a conflicting prescription shows the warning, and a patient escalation lands in the queue.

**As built:** a `copilot` module (summaries, prescription checks, drafts, alerts) and a `messaging` module (one thread per patient and doctor in their care). Interaction and allergy checks come from Claude reading the patient's records and the hospital's drug documents, not from a hand-written rules table; the Phase 4 allergy name match stays underneath. Summaries are structured (headline, sections, watch-outs), every point cites a record, and a Sonnet checker removes points the records don't back up; watch-outs may draw a reasoned inference from the facts they cite. Sonnet 5.5 does the work, Opus 5.5 only summarises long histories. The copilot uses the patients' existing consent for AI use of their records (wording widened, and the switch is now in Settings); without it, doctors see the records but no AI help. Signing past a serious warning needs an explicit go-ahead, and a check only counts for the exact medicines it checked. Alerts are made from the patient's chat: emergencies, unanswered questions and requests for a person; they go to the doctor last seen, else the next booked one. Patient–doctor messaging was added in this phase, with AI reply drafts the doctor edits; it refreshes by polling, and push notifications come later. The copilot has its own daily spending cap. While building it, the assistant was fixed so the emergency rules run even after the daily Claude budget is spent. Tried with real calls: a summary of a short history took about 15 seconds and 1.7 US cents, the check of an amoxicillin prescription for a patient with penicillin anaphylaxis raised a serious allergy warning with sources (0.6 cents), and a reply draft and a handover cost under a cent each.

---

## Phase 9: Hardening and release

**Goal:** safe, tested and installable.

- Security review: row-level security, append-only audit log, rate limits, token rotation and revocation, secrets handling, PHI kept out of logs.
- Accessibility pass: contrast, 44pt targets, screen-reader labels, large text sizes.
- Performance: list virtualization, image caching, API query review.
- Evaluation gates: red-flag escalation 100%, faithfulness above an agreed threshold.
- Maestro end-to-end flows: sign-up, onboarding, booking, asking a question, emergency.
- Deployment: Docker Compose on a server behind Caddy, database backups, EAS builds for Android and iOS.

**Done when:** installable builds run against the deployed server and all end-to-end flows and evaluation gates pass.

**As built so far:** the app connects to Postgres as a restricted `carely_app` role (no superuser, no BYPASSRLS); migrations run separately as the owner. Row-level security policies on every table with patient data let a patient read and change only their own rows, signed-out requests see none, and staff see all (which patients a doctor may open is still checked by the API). Free slots come from a database function that returns busy times only. The whole test suite runs as `carely_app`, and a test fails if a new table with a `patient_id` has no policy. The audit log is append-only for the app. Rate limits in Redis: per address for sign-in, per user for the assistant, voice, photos, copilot, messages and uploads, with a per-address backstop. "Sign out of all devices" ends every session at once, as do closing the account and a detected refresh-token theft. Logs mask emails, tokens and codes, and production hides SQL values in errors. Production refuses to start with development secrets, and hides the API docs. `python -m app.scripts.release_gate` checks safety (free; 45/45 emergencies, no false alarms), search (`--search`; 100% top-5) and answers (`--answers N`; costs Claude calls) against thresholds and exits non-zero on failure. The app had an accessibility pass (labels, roles, 44pt touch areas, contrast fixes to AA, large text, reduced motion), long lists moved to FlashList, and images to expo-image with caching. Maestro flows for sign-up, sign-in, onboarding, booking, a question and an emergency are written but not yet run (no Maestro CLI here). Deployment: `compose.prod.yaml` for one EC2 host behind Caddy with automatic HTTPS, a non-root production image, internal-only database, Redis and storage, nightly Postgres and file backups with retention and an off-site copy (backup and full restore tested locally), GitHub Actions CI, and a step-by-step `DEPLOY.md`. Still to do: deploy to the EC2 server, run the Maestro flows on a device, run the answer gate, and EAS builds (postponed by choice).

---

## Open decisions to settle along the way

- Which compliance rules apply (HIPAA, India's DPDP Act or GDPR), before Phase 2's consent screens are final.
- Where medicine images and drug data come from beyond the hospital's own catalogue (open: the upload endpoint is ready, no source chosen).
- The final care assistant character asset (Phase 1).
