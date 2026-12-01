import { describe, expect, it } from 'vitest';
import { courseSlugFor } from '../admin/courses.js';
import { offeringsOf } from '../application/offerings.js';
import { CATALOGUE } from '../courses/catalogue.js';
import { TUTORING_PATH, TUTORING_SLUG } from './tutoring.js';

/*
 * Language Arts tutoring (#331) is a static page at /classes/tutoring, which
 * Astro serves ahead of /classes/[slug]: a course at that slug would be hidden.
 */
describe('the tutoring page is not a course', () => {
  it('refuses a course title that slugs to the tutoring page, and accepts an ordinary one', () => {
    expect(() => courseSlugFor('Tutoring')).toThrow(/tutoring page/);
    expect(courseSlugFor('Tutoring Lab')).toBe('tutoring-lab');
  });

  it('is served at the tutoring slug under /classes', () => {
    expect(TUTORING_PATH).toBe(`/classes/${TUTORING_SLUG}`);
  });

  it('is in no catalogue course and no application offering', () => {
    expect(CATALOGUE.map((course) => course.slug)).not.toContain(TUTORING_SLUG);
    expect(offeringsOf(CATALOGUE).map(({ course }) => course.slug)).not.toContain(TUTORING_SLUG);
  });
});
