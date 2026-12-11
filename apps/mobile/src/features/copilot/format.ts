/** Pure helpers for the copilot screens. Unit-tested. */

type Kind = 'emergency' | 'asked_doctor' | 'unanswered';
type Sortable = { kind: Kind; status: 'open' | 'handled'; created_at: string };

/** Emergencies first, then patients who asked for a doctor, then questions it couldn't answer. */
const KIND_RANK: Record<Kind, number> = { emergency: 0, asked_doctor: 1, unanswered: 2 };

/** Open before handled; within that by kind; newest first. */
export function sortEscalations<T extends Sortable>(xs: T[]): T[] {
  return [...xs].sort(
    (a, b) =>
      (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0),
  );
}

/** 1-based number of a cited label in the list of sources, or 0 if it isn't there. */
export function citeNumber(label: string, sources: { label: string }[]): number {
  return sources.findIndex((s) => s.label === label) + 1;
}

/** "drug_interaction" -> "Drug interaction" */
export function kindLabel(kind: string): string {
  const k = kind.replace(/_/g, ' ').trim();
  return k ? k[0]!.toUpperCase() + k.slice(1) : 'Check';
}
