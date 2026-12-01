/**
 * The footer's builder credit (#332): "Website by" and the MWA Forge wordmark,
 * linked to the studio's site, on every page that has the footer.
 *
 * - `href`: the studio's site, exactly; no tracking parameters, since it is a
 *   thank-you, not a campaign.
 * - `lead`: the visible text beside the wordmark.
 * - `name`: the studio's name, spoken only (an `sr-only` span), because the
 *   wordmark beside it is decorative.
 * - `label`: the link's whole accessible name, `lead` then `name`, derived once
 *   here so the footer and its browser test read one value.
 *
 * Kept apart from `SITE_CREDIT` in `site.ts`, the staff page's own line (#150):
 * that wording is the Head of School's, and this one is the footer's.
 */
const href = 'https://mwaforge.com/';
const lead = 'Website by';
const name = 'MWA Forge';

export const FOOTER_CREDIT = {
  href,
  lead,
  name,
  label: `${lead} ${name}`,
} as const;
