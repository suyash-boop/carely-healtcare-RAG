/** Display helpers for visits. Pure functions, unit-tested. */

/** "14:30" -> "2:30 pm"; "09:00" -> "9:00 am"; "12:15" -> "12:15 pm". */
export function to12h(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

export type DayPart = 'Morning' | 'Afternoon' | 'Evening';

export function dayPart(hhmm: string): DayPart {
  const h = Number(hhmm.split(':')[0]);
  if (h < 12) return 'Morning';
  if (h < 17) return 'Afternoon';
  return 'Evening';
}

/** Groups slots by part of the day, keeping their order and dropping empty groups. */
export function groupByDayPart<T extends { time_label: string }>(slots: T[]): { part: DayPart; slots: T[] }[] {
  const order: DayPart[] = ['Morning', 'Afternoon', 'Evening'];
  return order
    .map((part) => ({ part, slots: slots.filter((s) => dayPart(s.time_label) === part) }))
    .filter((g) => g.slots.length > 0);
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "Today", "Tomorrow", "In 5 days", "Yesterday", "3 days ago". */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const days = Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

/** "Thu 12 Dec" -> { weekday: "Thu", day: "12", month: "Dec" } for the date stub. */
export function splitDateLabel(label: string): { weekday: string; day: string; month: string } {
  const [weekday = '', day = '', month = ''] = label.split(' ');
  return { weekday, day, month };
}

export const VISIT_TYPE_LABEL = { in_person: 'In person', video: 'Video call' } as const;

export const STATUS_LABEL = {
  booked: 'Booked',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'Missed',
} as const;

/** Minutes to "7h 45m" parts for the sleep tile. */
export function hoursAndMinutes(totalMinutes: number): { hours: number; minutes: number } {
  const m = Math.max(0, Math.round(totalMinutes));
  return { hours: Math.floor(m / 60), minutes: m % 60 };
}
