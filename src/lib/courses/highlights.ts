import type { Course } from './course.js';

/**
 * The classes the site draws attention to (#328): the ones the office ticked
 * "New this spring" on in Admin › Courses.
 *
 * One list for every surface that shows them — the Classes page's box and the
 * home page's section — so both agree, and both render nothing at all when it
 * is empty. Read from the flag, never from a list of slugs, so next term's
 * classes need a tick and no code change.
 */
export function highlightedCourses(courses: readonly Course[]): Course[] {
  return courses.filter((course) => course.highlighted);
}
