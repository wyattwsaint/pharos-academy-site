/**
 * PROTOTYPE — throwaway. #328 (new this term) + #330 (closed for this year).
 *
 * Question: how should the site mark a class that is new and open this spring
 * beside one that is closed for the year but coming back? Three variants on the
 * real pages, switched with `?variant=a|b|c`. No variant param = the site as it
 * is today.
 *
 * The flags are hard-coded here because the course record has no column for
 * them yet. The real build reads two booleans off the course (see the Agent
 * Briefs). Nothing here writes to the database.
 */

export type Variant = 'a' | 'b' | 'c';
export type TermStatus = 'new' | 'open' | 'closed';

export const VARIANTS: readonly { key: Variant; name: string }[] = [
  { key: 'a', name: 'Badges and a spring section' },
  { key: 'b', name: 'Spring first, the rest set apart' },
  { key: 'c', name: 'Open now / back next year filter' },
];

/** The four spring classes (#328, with the maintainer's ruling: Grades 5–8 only). */
const NEW_THIS_TERM = new Set([
  'drawing-and-painting-grades-5-8',
  'pilgrims-progress-for-kids',
  'insect-explorers',
  'what-is-a-community',
]);

/** Open, but not new (#330's exception). */
const OPEN = new Set(['letter-of-the-week']);

export function statusOf(slug: string): TermStatus {
  if (NEW_THIS_TERM.has(slug)) return 'new';
  if (OPEN.has(slug)) return 'open';
  return 'closed';
}

/**
 * The home timetable is a hand-kept grid whose cells do not all carry a slug,
 * so its cells are keyed by cell id here.
 */
const TIMETABLE_STATUS: Record<string, TermStatus> = {
  'pilgrims-progress': 'new',
  // Holds two spring electives (What Is a Community?, Insect Explorers) and two
  // fall ones; the cell is open because the spring half is.
  'six-week-electives': 'new',
  'drawing-painting': 'new',
  'letter-of-the-week': 'open',
};

export function timetableStatusOf(cellId: string): TermStatus {
  return TIMETABLE_STATUS[cellId] ?? 'closed';
}

export function variantOf(url: URL): Variant | null {
  const v = url.searchParams.get('variant')?.toLowerCase();
  return v === 'a' || v === 'b' || v === 'c' ? v : null;
}

/** Short names for the spring strip and home section. */
export const SHORT_TITLE: Record<string, string> = {
  'drawing-and-painting-grades-5-8': 'Introduction to Drawing and Painting',
  'pilgrims-progress-for-kids': 'The Pilgrim’s Progress for Kids',
  'insect-explorers': 'Insect Explorers',
  'what-is-a-community': 'What Is a Community?',
};
