import { to12h } from '@/features/visits/format';

/** Whole years since an ISO date of birth ("1990-06-15"), or null if it can't be read. */
export function ageFrom(iso: string | null | undefined, today: Date = new Date()): number | null {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  let age = today.getFullYear() - y;
  const month = today.getMonth() + 1;
  if (month < m || (month === m && today.getDate() < d)) age -= 1;
  return age >= 0 ? age : null;
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** [0, 1, 2, 4] -> "Mon–Wed, Fri". Runs of three or more days collapse to a range. */
export function dayRanges(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j += 1;
    const run = sorted.slice(i, j + 1).map((d) => WEEKDAYS[d] ?? '?');
    parts.push(run.length >= 3 ? `${run[0]}–${run[run.length - 1]}` : run.join(', '));
    i = j + 1;
  }
  return parts.join(', ');
}

type Hours = { weekday: number; start: string; end: string };

/**
 * Weekly hours as short lines, days with the same times grouped:
 * Mon–Fri 9:00–17:00 and Sat 10:00–13:00 -> ["Mon–Fri 9:00 am–5:00 pm", "Sat 10:00 am–1:00 pm"].
 */
export function hoursSummary(hours: Hours[]): string[] {
  const groups = new Map<string, number[]>();
  for (const h of hours) {
    const key = `${h.start}|${h.end}`;
    groups.set(key, [...(groups.get(key) ?? []), h.weekday]);
  }
  return [...groups.entries()]
    .sort((a, b) => Math.min(...a[1]) - Math.min(...b[1]))
    .map(([key, days]) => {
      const [start = '', end = ''] = key.split('|');
      return `${dayRanges(days)} ${to12h(start)}–${to12h(end)}`;
    });
}

/** "09:30" -> 570. */
export function toMinutes(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** 570 -> "09:30". */
export function fromMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(total, 23 * 60 + 59));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

/** "$0.42" style money for the copilot budget. */
export function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}
