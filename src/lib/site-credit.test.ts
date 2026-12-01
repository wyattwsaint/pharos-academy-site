import { describe, expect, it } from 'vitest';

import { FOOTER_CREDIT } from './site-credit.js';

/**
 * The footer's builder credit (#332). The href is pinned as a literal: a
 * tracking parameter or a trailing path is a change somebody makes on purpose.
 */
describe('the footer credit', () => {
  it('links to exactly https://mwaforge.com/, with no query string', () => {
    expect(FOOTER_CREDIT.href).toBe('https://mwaforge.com/');
    expect(new URL(FOOTER_CREDIT.href).search).toBe('');
  });

  it('is named for MWA Forge, beginning with the visible "Website by"', () => {
    expect(`${FOOTER_CREDIT.lead} ${FOOTER_CREDIT.name}`).toBe('Website by MWA Forge');
  });

  it('carries the whole name as `label`, the visible lead then the spoken name', () => {
    expect(FOOTER_CREDIT.label).toBe('Website by MWA Forge');
    expect(FOOTER_CREDIT.label).toBe(`${FOOTER_CREDIT.lead} ${FOOTER_CREDIT.name}`);
  });
});
