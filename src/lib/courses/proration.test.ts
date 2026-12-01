import { describe, expect, it } from 'vitest';

import { offeringPrice } from '../application/application.js';
import { offeringKey, offeringsOf } from '../application/offerings.js';
import type { SchoolYear } from '../calendar/year.js';
import { SEEDED_MONEY_SETTINGS } from '../money/settings.js';
import { CATALOGUE } from './catalogue.js';
import type { Course } from './course.js';
import {
  chargedForRemaining,
  countsFor,
  joinsPartway,
  meetingCounts,
  proratedLine,
  proratedPrice,
  stillOffered,
} from './proration.js';

/**
 * #334 — a prorating course is priced on the application at the share of its
 * meetings still to come, counted from the day the family submits.
 *
 * A small year of its own, so every count below is worked by hand: Thursdays,
 * four meetings a semester, and one closure in the fall that pushes the fall's
 * fourth meeting a week later rather than dropping it.
 *
 *   fall    3 Sep, 10 Sep, (17 Sep closed), 24 Sep, 1 Oct
 *   spring  7 Jan, 14 Jan, 21 Jan, 28 Jan
 *
 * Letter of the Week is 28 weeks × 1½ hours at the standard $10, so $420 for
 * the year whatever the calendar says — the full price never comes from it.
 */

const year: SchoolYear = {
  label: '2026–2027',
  terms: [
    { semester: 'fall', track: 'Thursday', firstClassDate: '2026-09-03', weeks: 4 },
    { semester: 'spring', track: 'Thursday', firstClassDate: '2027-01-07', weeks: 4 },
  ],
  closures: [{ date: '2026-09-17', label: 'Closed' }],
  lastEditedBy: null,
  lastEditedAt: null,
};

const letter = CATALOGUE.find((course) => course.slug === 'letter-of-the-week')!;
const prorating: Course = { ...letter, prorate: true };
const settings = SEEDED_MONEY_SETTINGS;

describe('the prorated price (#334)', () => {
  it('charges a mid-year joiner round(remaining ÷ total × full), counting a meeting on the day and never a closure', () => {
    const offering = { course: prorating, unit: 'year' as const };
    const counts = meetingCounts(year, offering, '2026-09-24');

    // 24 Sep itself and the five after it, of eight: $420 × 6/8.
    expect(counts).toEqual({ remaining: 6, total: 8 });
    expect(offeringPrice(offering, settings, counts)).toBe(315);
  });

  it('charges a family applying before the first meeting the full price', () => {
    const offering = { course: prorating, unit: 'year' as const };
    const counts = meetingCounts(year, offering, '2026-08-15');

    expect(counts).toEqual({ remaining: 8, total: 8 });
    expect(offeringPrice(offering, settings, counts)).toBe(420);
  });

  it('stops offering a class with no meetings left, and keeps one that has a meeting today', () => {
    // Sold by the year or by either semester, so the fall can end on its own.
    const offerings = offeringsOf([{ ...prorating, enrolmentUnits: ['year', 'fall', 'spring'] }]);
    const fallKey = 'letter-of-the-week:fall';

    // 2 Oct: the fall's last meeting was yesterday; the year and spring go on.
    const afterFall = countsFor(year, offerings, '2026-10-02');
    expect(afterFall[fallKey]).toEqual({ remaining: 0, total: 4 });
    expect(stillOffered(offerings, afterFall).map(offeringKey)).not.toContain(fallKey);
    expect(stillOffered(offerings, afterFall).map(offeringKey)).toContain('letter-of-the-week:spring');

    // 1 Oct: the last fall meeting is today, so the fall is still on offer.
    expect(stillOffered(offerings, countsFor(year, offerings, '2026-10-01')).map(offeringKey)).toContain(fallKey);
  });

  it('rounds to the whole dollar', () => {
    // $420 × 3/7 = $180, × 2/7 = $120; $100 × 1/3 = $33.33 → $33, × 2/3 = $66.67 → $67.
    expect(proratedPrice(100, { remaining: 1, total: 3 })).toBe(33);
    expect(proratedPrice(100, { remaining: 2, total: 3 })).toBe(67);
    expect(proratedPrice(420, { remaining: 3, total: 7 })).toBe(180);
  });
});

describe('what the application says about a prorated class (#334, pick A)', () => {
  const course = CATALOGUE.find((one) => one.slug === 'algebra-1')!;

  it('names the share, the meetings remaining and the full price on one line', () => {
    expect(proratedLine({ course, unit: 'year' }, 420, { remaining: 16, total: 28 })).toBe(
      '$240 for the 16 of 28 meetings remaining (full year $420)',
    );
  });

  it('says so beside the tuition, by the course’s name', () => {
    expect(chargedForRemaining('Letter of the Week')).toBe(
      'Letter of the Week is charged only for the meetings remaining.',
    );
  });

  it('says nothing before the first meeting, when the price is the full one', () => {
    expect(joinsPartway({ remaining: 28, total: 28 })).toBe(false);
    expect(joinsPartway({ remaining: 16, total: 28 })).toBe(true);
    expect(joinsPartway(undefined)).toBe(false);
  });
});
