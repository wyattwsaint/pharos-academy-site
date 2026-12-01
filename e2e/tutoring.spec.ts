import { expect, test } from '@playwright/test';

import { telHref } from '../src/lib/admin/school-details.js';
import { SEEDED_SCHOOL_DETAILS } from '../src/lib/db/migrations.js';
import { TUTORING_AREAS, TUTORING_PATH } from '../src/lib/tutoring/tutoring.js';

/**
 * Private Language Arts tutoring (#331), over real HTTP.
 *
 * The route list, sitemap and `llms.txt` are `src/lib/llms.test.ts`'s; zero axe
 * violations at five widths is `accessibility.spec.ts`'s, where the page is one
 * line on the surface list. What only a browser shows is that a family can
 * reach the page from Classes and from the footer, that it names the offer, and
 * that the call button dials the School details phone.
 */

test.describe('Language Arts tutoring', () => {
  test('is reached from the Classes header', async ({ page }) => {
    await page.goto('/classes');
    await page
      .locator('[data-tutoring-entry]')
      .getByRole('link', { name: 'private Language Arts tutoring' })
      .click();

    await expect(page).toHaveURL(new RegExp(`${TUTORING_PATH}$`));
    await expect(page.locator('h1')).toHaveText('Private Language Arts Tutoring');
  });

  test('is reached from the footer on any page', async ({ page }) => {
    await page.goto('/');
    await page.locator('footer').getByRole('link', { name: 'Language Arts tutoring' }).click();

    await expect(page).toHaveURL(new RegExp(`${TUTORING_PATH}$`));
  });

  test('names the audience and the four areas', async ({ page }) => {
    await page.goto(TUTORING_PATH);

    await expect(page.locator('main')).toContainText('middle and high school students');
    const areas = page.locator('[data-section="tutoring-areas"] li');
    await expect(areas).toHaveText([...TUTORING_AREAS]);
  });

  test('calls the school phone from School details, top and bottom', async ({ page }) => {
    await page.goto(TUTORING_PATH);

    const calls = page.locator('[data-tutoring-call]');
    await expect(calls).toHaveCount(2);
    for (const call of await calls.all()) {
      await expect(call).toHaveAttribute('href', telHref(SEEDED_SCHOOL_DETAILS.phone));
      await expect(call).toContainText(SEEDED_SCHOOL_DETAILS.phone);
      await expect(call).toContainText('to arrange');
    }
  });

  test('is not a class: no class list or application offers it', async ({ page }) => {
    for (const path of ['/classes', '/classes/by-day', '/classes/descriptions']) {
      await page.goto(path);
      // The header line and the footer link it; anything else in the page body
      // would be tutoring listed as a class.
      await expect(page.locator(`main a[href="${TUTORING_PATH}"]`)).toHaveCount(1);
      await expect(page.locator(`[data-tutoring-entry] a[href="${TUTORING_PATH}"]`)).toHaveCount(1);
      await expect(page.locator('main')).not.toContainText(/Tutoring/);
    }
  });
});
