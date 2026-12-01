/**
 * PROTOTYPE (#329, #334) — throwaway, never merge.
 *
 * Three variants of the Letter of the Week "join any time, prorated" note
 * (#329) and the application's prorated price (#334), switchable with
 * `?variant=a|b|c` on /classes, /classes/letter-of-the-week and
 * /admissions/apply. No `?variant` is the page as it is today.
 * `&prorate=0` on the application shows #329 alone: the "office will
 * confirm" note, before #334's real proration ships.
 *
 * The note is a stub standing in for the office-editable course field, and
 * the proration figures are computed here for the view only. No money logic,
 * no migration, no stored value.
 */
import type { SchoolYear } from '../calendar/year.js';
import { schoolToday } from '../calendar/year.js';
import type { Course } from './course.js';
import { courseMeetings } from './meetings.js';

export type ProtoVariant = 'a' | 'b' | 'c';

export const PROTO_VARIANTS: { key: ProtoVariant; name: string }[] = [
  { key: 'a', name: 'Quiet line' },
  { key: 'b', name: 'Callout and price column' },
  { key: 'c', name: 'Footnote and worked sum' },
];

/** The variant asked for, or null for today's page. Dev server only. */
export function protoVariant(url: URL): ProtoVariant | null {
  if (!import.meta.env.DEV) return null;
  const asked = url.searchParams.get('variant')?.toLowerCase();
  return asked === 'a' || asked === 'b' || asked === 'c' ? asked : null;
}

/** Whether the application shows #334's proration (default) or #329's note alone. */
export function protoProrates(url: URL): boolean {
  return url.searchParams.get('prorate') !== '0';
}

/** Stub for the office-editable per-course note (#329). */
const NOTES: Record<string, string> = {
  'letter-of-the-week':
    'New students are welcome at any time. Tuition is prorated to the weeks remaining.',
};

export function protoNote(course: Course): string | null {
  return NOTES[course.slug] ?? null;
}

/** #329's line beside the offering on the application. */
export const PROTO_OFFICE_NOTE = 'Joining partway through the year? The office will confirm your prorated amount.';

export type ProtoProration = { remaining: number; total: number; full: number; prorated: number };

/**
 * View-only proration (#334): meetings from today on, over all meetings, of
 * the full price, rounded to the dollar. A meeting today counts as remaining.
 */
export function protoProration(
  year: SchoolYear,
  course: Course,
  full: number,
  now = new Date(),
): ProtoProration | null {
  if (!protoNote(course)) return null;
  const { dates } = courseMeetings(year, course);
  if (dates.length === 0) return null;
  const today = schoolToday(now);
  const remaining = dates.filter((date) => date >= today).length;
  return {
    remaining,
    total: dates.length,
    full,
    prorated: Math.round((remaining / dates.length) * full),
  };
}
