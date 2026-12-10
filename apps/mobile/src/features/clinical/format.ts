/** Display helpers for clinical records. Pure functions, unit-tested. */

type Allergy = { substance: string; severity: string; category?: string; reaction?: string | null };
type Brief = { age: number | null; sex: string | null; allergies: Allergy[]; no_known_allergies: boolean };

const SEX: Record<string, string> = { female: 'Female', male: 'Male', other: 'Other', intersex: 'Intersex' };

/** "54, Female"; "Female"; "54"; "" */
export function ageSex(p: Pick<Brief, 'age' | 'sex'>): string {
  const sex = p.sex ? (SEX[p.sex] ?? p.sex) : null;
  return [p.age != null ? String(p.age) : null, sex].filter(Boolean).join(', ');
}

export type AllergyState =
  | { kind: 'allergies'; text: string; severe: boolean }
  | { kind: 'none'; text: string }
  | { kind: 'unknown'; text: string };

/** What the pinned allergy pill says. Severe ones go first. */
export function allergyState(p: Pick<Brief, 'allergies' | 'no_known_allergies'>): AllergyState {
  if (p.allergies.length) {
    const rank = (s: string) => (s === 'anaphylaxis' ? 0 : s === 'severe' ? 1 : s === 'moderate' ? 2 : 3);
    const sorted = [...p.allergies].sort((a, b) => rank(a.severity) - rank(b.severity));
    return {
      kind: 'allergies',
      text: `Allergic to ${listOf(sorted.map((a) => a.substance))}`,
      severe: sorted.some((a) => rank(a.severity) <= 1),
    };
  }
  if (p.no_known_allergies) return { kind: 'none', text: 'No known allergies' };
  return { kind: 'unknown', text: 'Allergies not recorded' };
}

/** "a", "a and b", "a, b and c" */
export function listOf(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Does this medicine look like something the patient is allergic to? Matches on whole
 * words of the allergy against the medicine's name, generic name and class. A prompt to
 * double-check, not a full interaction check (that comes with the copilot). */
export function allergyMatch(
  medicine: { name: string; generic_name?: string | null; drug_class?: string | null },
  allergies: Allergy[],
): Allergy | null {
  const haystack = [medicine.name, medicine.generic_name, medicine.drug_class].filter(Boolean).join(' ').toLowerCase();
  const words = haystack.split(/[^a-z0-9]+/).filter(Boolean);
  for (const a of allergies) {
    const key = a.substance.toLowerCase().trim();
    if (!key) continue;
    if (haystack.includes(key)) return a;
    const first = key.split(/[^a-z0-9]+/)[0] ?? '';
    // "Penicillins" or "Sulfa drugs": match the stem against whole words.
    const stem = first.replace(/s$/, '');
    if (stem.length >= 4 && words.some((w) => w === stem || w === `${stem}s`)) return a;
  }
  return null;
}

export type Flag = 'low' | 'normal' | 'high';

export const FLAG_LABEL: Record<Flag, string> = { low: 'Low', normal: 'In range', high: 'High' };

function num(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/** "4 to 5.6 %"; "Below 100 mg/dL"; "Above 40 mg/dL" */
export function rangeLabel(low: number | null | undefined, high: number | null | undefined, unit: string): string {
  if (low != null && high != null) return `${num(low)} to ${num(high)} ${unit}`;
  if (high != null) return `Below ${num(high)} ${unit}`;
  if (low != null) return `Above ${num(low)} ${unit}`;
  return unit;
}

/**
 * Where a value sits on a range bar whose middle half (0.25 to 0.75) is the typical range.
 * One-sided ranges put the boundary at 0.5. Clamped to the bar.
 */
export function rangePosition(value: number, low: number | null | undefined, high: number | null | undefined): number {
  const clamp = (x: number) => Math.min(0.97, Math.max(0.03, x));
  if (low != null && high != null && high > low) {
    return clamp(0.25 + ((value - low) / (high - low)) * 0.5);
  }
  if (high != null && high > 0) return clamp((value / high) * 0.5);
  if (low != null && low > 0) return clamp(0.5 + ((value - low) / low) * 0.5);
  return 0.5;
}

/** "120/80"; null if no blood pressure. */
export function bpLabel(v: { systolic?: number | null; diastolic?: number | null }): string | null {
  return v.systolic != null && v.diastolic != null ? `${v.systolic}/${v.diastolic}` : null;
}

export function durationLabel(days: number | null | undefined): string {
  if (!days) return 'Ongoing';
  if (days === 1) return '1 day';
  if (days % 30 === 0) return days === 30 ? '1 month' : `${days / 30} months`;
  if (days % 7 === 0) return days === 7 ? '1 week' : `${days / 7} weeks`;
  return `${days} days`;
}

export const DURATIONS = [3, 5, 7, 14, 30, 90, null] as const;

export const FREQUENCIES = ['Once a day', 'Twice a day', 'Three times a day', 'When needed'] as const;

export const INSTRUCTIONS = ['After food', 'Before food', 'At bedtime', 'With water'] as const;

/** Sensible dose choices for each form of medicine. */
export function doseOptions(form: string | null | undefined): string[] {
  switch (form) {
    case 'tablet':
      return ['1 tablet', '½ tablet', '2 tablets'];
    case 'capsule':
      return ['1 capsule', '2 capsules'];
    case 'syrup':
      return ['5 mL', '10 mL', '2.5 mL'];
    case 'inhaler':
      return ['1 puff', '2 puffs'];
    case 'injection':
      return ['As directed', '10 units', '20 units'];
    case 'drops':
      return ['1 drop', '2 drops'];
    case 'cream':
      return ['Apply thinly'];
    case 'sachet':
      return ['1 sachet'];
    default:
      return ['1 tablet', '1 capsule', '5 mL'];
  }
}

export type VisitPhase = 'upcoming' | 'now' | 'late' | 'in_visit' | 'done' | 'no_show';

export const PHASE_LABEL: Record<VisitPhase, string> = {
  upcoming: 'Booked',
  now: 'Due now',
  late: 'Waiting',
  in_visit: 'In visit',
  done: 'Seen',
  no_show: "Didn't come",
};

/** Minutes since local midnight for an ISO time (device time). */
export function minutesOfDay(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * The span the day rail covers: from the hour before the first visit to the hour after the
 * last one, widened to include "now" when it falls inside the working day.
 */
export function railSpan(visits: { starts_at: string; ends_at: string }[], now: Date): { start: number; end: number } | null {
  if (!visits.length) return null;
  const starts = visits.map((v) => minutesOfDay(v.starts_at));
  const ends = visits.map((v) => minutesOfDay(v.ends_at) || 24 * 60);
  let start = Math.floor(Math.min(...starts) / 60) * 60;
  let end = Math.ceil(Math.max(...ends) / 60) * 60;
  const n = now.getHours() * 60 + now.getMinutes();
  if (n >= start - 120 && n < start) start = Math.floor(n / 60) * 60;
  if (n > end && n <= end + 120) end = Math.ceil(n / 60) * 60;
  if (end - start < 120) end = start + 120;
  return { start, end };
}

/** "9 am", "12 pm", "3 pm" for rail ticks. */
export function hourLabel(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  return `${h % 12 === 0 ? 12 : h % 12} ${h >= 12 ? 'pm' : 'am'}`;
}

/** "2.4 MB", "820 KB" */
export function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "Good morning" etc., by the device's clock. */
export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** "Dr Rohan Mehta" -> "Dr Mehta" */
export function doctorShortName(full: string): string {
  const words = full.trim().split(/\s+/);
  const hasTitle = /^dr\.?$/i.test(words[0] ?? '');
  const rest = hasTitle ? words.slice(1) : words;
  if (rest.length === 0) return full;
  return `Dr ${rest[rest.length - 1]}`;
}
