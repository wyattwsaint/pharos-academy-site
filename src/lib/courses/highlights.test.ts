import { describe, expect, it } from 'vitest';

import { CATALOGUE } from './catalogue.js';
import { highlightedCourses } from './highlights.js';

/**
 * What the "New this spring" box and the home page's section list (#328).
 * Both pages render the surface only when this is non-empty.
 */
describe('the highlighted classes', () => {
  it('are the ticked ones, in the order the catalogue gives them', () => {
    const ticked = new Set(['what-is-a-community', 'insect-explorers']);
    const courses = CATALOGUE.map((course) => ({
      ...course,
      highlighted: ticked.has(course.slug),
    }));
    const order = courses.map((course) => course.slug).filter((slug) => ticked.has(slug));

    expect(highlightedCourses(courses).map((course) => course.slug)).toEqual(order);
  });

  it('are none when nothing is ticked, so no surface renders', () => {
    expect(highlightedCourses(CATALOGUE)).toEqual([]);
  });
});
