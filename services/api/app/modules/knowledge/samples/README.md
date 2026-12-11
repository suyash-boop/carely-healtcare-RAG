# Sample knowledge base

Original documents written for development and testing. They are general patient
information, **not reviewed by a clinician**, and must be replaced with the hospital's own
approved material before real patients use the assistant.

- `hospital/`, `drugs/`, `guidelines/`: one Markdown file per document. The file name (for
  example `hospital/visiting-hours`) is the document's `source_key`.
- `eval.json`: retrieval evaluation questions. Each names the document that answers it.

`pnpm api:seed` loads them. Seeding again skips documents that are already there.
