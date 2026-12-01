/**
 * The footer's builder credit (#332): "Website by" and the MWA Forge wordmark,
 * linked to the studio's site, on every page that has the footer.
 *
 * `lead` is the visible text; `name` is spoken only (the wordmark beside it is
 * decorative), so the link's accessible name is "Website by MWA Forge". The
 * href carries no tracking parameters — it is a thank-you, not a campaign.
 *
 * Kept apart from `SITE_CREDIT` in `site.ts`, the staff page's own line (#150):
 * that wording is the Head of School's, and this one is the footer's.
 */
export const FOOTER_CREDIT = {
  href: 'https://mwaforge.com/',
  lead: 'Website by',
  name: 'MWA Forge',
} as const;
