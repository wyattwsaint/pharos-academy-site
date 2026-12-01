import { describe, expect, it } from 'vitest';

import { offeringPrice } from '../application/application.js';
import type { SchoolYear } from '../calendar/year.js';
import { SEEDED_MONEY_SETTINGS } from '../money/settings.js';
import { CATALOGUE } from './catalogue.js';
import type { Course } from './course.js';
import { meetingCounts } from './proration.js';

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
});
