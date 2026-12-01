/**
 * What a family joining partway through the year pays for a prorating course
 * (#334, ADR-0026).
 *
 * A course the office marks as prorating is charged at the share of its
 * meetings still to come: meetings remaining ÷ total meetings × the offering's
 * full price, rounded to the whole dollar. Tuition only — the registration fee
 * and the class deposit never pass through here.
 *
 * **The meetings are the real ones**, from `meetingDatesOn`: the school year's
 * terms on the course's day tracks, closures skipped. Not the course's `weeks`
 * figure, which is what prices the full year and says nothing about where in
 * the year today is. And **per offering**: a year course bought by the fall
 * counts the fall's meetings, so each enrolment unit prorates against its own
 * dates.
 *
 * **Counted from the day the application is submitted**, and a meeting on that
 * day counts as remaining — the family can still walk in that morning.
 *
 * **Two counts are frozen, never a price.** At submission the application
 * records `{ remaining, total }` per prorated offering; every later recompute
 * (the admin screen, the confirmation, the emails) prices from those counts and
 * the frozen agreed terms. A calendar edit or the office switching the setting
 * off afterwards changes nothing an existing application owes, and a row with
 * no counts — every application sent before this shipped — is full price.
 */

import { offeringKey, unitLabel, type Offering } from '../application/offerings.js';
import type { SchoolYear } from '../calendar/year.js';
import { formatMoney } from '../money/settings.js';
import type { Course, EnrolmentUnit } from './course.js';
import { meetingDatesOn } from './slots.js';

/** How many of an offering's meetings were still to come, of how many in all. */
export type MeetingCounts = { remaining: number; total: number };

/**
 * The frozen counts on one application, by offering key (`<slug>:<unit>`).
 *
 * Keyed by offering rather than by child: two children taking the same class
 * on the same day have the same counts, and the key is what the row already
 * stores for each child's classes.
 */
export type FrozenCounts = Readonly<Record<string, MeetingCounts>>;

/**
 * An offering's meeting counts as of `today` (`YYYY-MM-DD`, the school's own
 * day), or null when it is not prorated: the course does not prorate, or its
 * dates are not known (a block with no start date) or are none at all.
 *
 * Before the first meeting every meeting is remaining, so the ratio is 1 and
 * the price is full. After the last none is, and the offering is not offered
 * (`hasEnded`).
 */
export function meetingCounts(
  year: SchoolYear,
  offering: { course: Course; unit: EnrolmentUnit },
  today: string,
): MeetingCounts | null {
  if (!offering.course.prorate) return null;
  const dates = offeringDates(year, offering);
  if (dates === null || dates.length === 0) return null;
  return { remaining: dates.filter((date) => date >= today).length, total: dates.length };
}

/**
 * The price for the meetings remaining, to the whole dollar. No counts is the
 * full price — the state of every course that does not prorate and every
 * application frozen before proration existed.
 */
export function proratedPrice(full: number, counts: MeetingCounts | null | undefined): number {
  if (!counts || counts.total === 0) return full;
  return Math.round((counts.remaining / counts.total) * full);
}

/**
 * Today's counts for every prorated offering in `offerings`, by offering key.
 * An offering that does not prorate is absent, which prices it in full.
 */
export function countsFor(
  year: SchoolYear,
  offerings: readonly Offering[],
  today: string,
): FrozenCounts {
  const counts: Record<string, MeetingCounts> = {};
  for (const offering of offerings) {
    const one = meetingCounts(year, offering, today);
    if (one !== null) counts[offeringKey(offering)] = one;
  }
  return counts;
}

/**
 * The offerings a family can still choose: every one but a prorated offering
 * with no meetings left (`remaining` 0). The last meeting's own day still
 * counts, so an offering is on offer until the day after it.
 */
export function stillOffered(offerings: readonly Offering[], counts: FrozenCounts): Offering[] {
  return offerings.filter((offering) => !hasEnded(counts[offeringKey(offering)]));
}

/**
 * Whether the family is joining after the first meeting, which is when the
 * application says anything about proration (pick A). Before it the price is
 * the full one and there is nothing to explain.
 */
export function joinsPartway(counts: MeetingCounts | undefined): boolean {
  return counts !== undefined && counts.remaining > 0 && counts.remaining < counts.total;
}

/** The gold line under a prorated class on the application (pick A). */
export function proratedLine(offering: Offering, full: number, counts: MeetingCounts): string {
  return (
    `${formatMoney(proratedPrice(full, counts))} for the ${counts.remaining} of ${counts.total} ` +
    `meetings remaining (${unitLabel(offering.unit).toLowerCase()} ${formatMoney(full)})`
  );
}

/** The sentence the tuition line adds while a prorated class is ticked (pick A). */
export function chargedForRemaining(courseTitle: string): string {
  return `${courseTitle} is charged only for the meetings remaining.`;
}

/** Whether a prorated offering has no meetings left. No counts never has. */
export function hasEnded(counts: MeetingCounts | undefined): boolean {
  return counts !== undefined && counts.remaining === 0;
}

/**
 * Every date one offering meets, each once: the course's tracks merged, the
 * selected unit's dates only. Null when a block's dates are not set yet.
 */
function offeringDates(
  year: SchoolYear,
  offering: { course: Course; unit: EnrolmentUnit },
): string[] | null {
  const dates = new Set<string>();
  for (const track of offering.course.days) {
    const onTrack = meetingDatesOn(year, track, offering.unit, offering.course.dates);
    if (onTrack === null) return null;
    for (const date of onTrack) dates.add(date);
  }
  return [...dates];
}
