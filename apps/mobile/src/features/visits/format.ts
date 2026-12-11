/** Display helpers for visits. Pure functions, unit-tested. Text comes from the current language. */

import { i18n } from '@/lib/i18n';

/** "14:30" -> "2:30 pm"; "09:00" -> "9:00 am"; "12:15" -> "12:15 pm". */
export function to12h(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? i18n.t('common:pm') : i18n.t('common:am');
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** A server time label in the app's 12-hour style: "19:23" -> "7:23 pm",
 *  "Fri 11 Dec, 19:23" -> "Fri 11 Dec, 7:23 pm"; anything else is left as it is. */
export function clock12h(label: string): string {
  return label.replace(/\b(\d{1,2}:\d{2})$/, (hhmm) => to12h(hhmm));
}

export type DayPart = 'Morning' | 'Afternoon' | 'Evening';

const DAY_PART_KEY = { Morning: 'morning', Afternoon: 'afternoon', Evening: 'evening' } as const;

/** The part of the day as people read it: "Morning", or "सुबह" in Hindi. */
export function dayPartLabel(part: DayPart): string {
  return i18n.t(`common:${DAY_PART_KEY[part]}`);
}

/** Read aloud for a group of times: "Morning times". */
export function dayPartTimesLabel(part: DayPart): string {
  return i18n.t(`visits:partTimes.${DAY_PART_KEY[part]}`);
}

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

/** Whole calendar days from now to `iso`: 0 today, 1 tomorrow, -1 yesterday. */
export function daysFromNow(iso: string, now: Date = new Date()): number {
  return Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / 86_400_000);
}

/** "Today", "Tomorrow", "In 5 days", "Yesterday", "3 days ago". */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const days = daysFromNow(iso, now);
  if (days === 0) return i18n.t('common:today');
  if (days === 1) return i18n.t('common:tomorrow');
  if (days === -1) return i18n.t('common:yesterday');
  return days > 0 ? i18n.t('common:inDays', { count: days }) : i18n.t('common:daysAgo', { count: -days });
}

/** "Thu 12 Dec" -> { weekday: "Thu", day: "12", month: "Dec" } for the date stub. */
export function splitDateLabel(label: string): { weekday: string; day: string; month: string } {
  const [weekday = '', day = '', month = ''] = label.split(' ');
  return { weekday, day, month };
}

/** "In person" or "Video call". */
export function visitTypeLabel(type: 'in_person' | 'video'): string {
  return type === 'video' ? i18n.t('common:videoCall') : i18n.t('common:inPerson');
}

export type VisitStatus = 'booked' | 'cancelled' | 'completed' | 'no_show';

/** "Booked", "Cancelled", "Completed", "Missed". */
export function statusLabel(status: VisitStatus): string {
  return i18n.t(`visits:status.${status}`);
}

/** Minutes to "7h 45m" parts for the sleep tile. */
export function hoursAndMinutes(totalMinutes: number): { hours: number; minutes: number } {
  const m = Math.max(0, Math.round(totalMinutes));
  return { hours: Math.floor(m / 60), minutes: m % 60 };
}
