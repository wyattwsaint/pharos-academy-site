/**
 * Private Language Arts tutoring (#331).
 *
 * The school offers it, and it is **not a course**: there is no age band, no
 * timetable slot, no application offering and no fee behind it. A family calls
 * the school to arrange it, so the page is static copy plus the School details
 * phone, and nothing here touches the catalogue, `offeringsOf` or the money
 * settings.
 *
 * It lives under `/classes` because that is where a family looking for teaching
 * goes, and the Classes header links it. The address is a static page, which
 * Astro serves ahead of `/classes/[slug]`, so a course whose title slugified to
 * `tutoring` would be hidden behind it; the course editor refuses that title.
 */
/** The slug no course may take, because the tutoring page is served there. */
export const TUTORING_SLUG = 'tutoring';

export const TUTORING_PATH = `/classes/${TUTORING_SLUG}`;

/** The four areas of Language Arts the tutoring covers, in the order the page lists them. */
export const TUTORING_AREAS = ['Writing', 'Speech', 'Literature', 'Grammar'] as const;
