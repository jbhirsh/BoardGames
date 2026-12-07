import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { SCENARIOS, collectionIn, prepare, shoot } from './visual';

// Every screen, in both themes (dark first), on the desktop and on the
// iPhone: the visual-* projects in playwright.config.ts both run this one
// file, so no state can be shot on one viewport alone unless its scenario
// says `only` (see visual.ts).
for (const theme of ['dark', 'light'] as const) {
  test.describe(`${theme} theme`, () => {
    for (const scenario of SCENARIOS) {
      const shot = async ({ page }: { page: Page }) => {
        await prepare(page, theme);
        await scenario.open(page);
        await shoot(page, `${scenario.name}-${theme}`);
      };
      // A phone-only state is tagged, and the desktop project leaves out what
      // carries the tag (playwright.config.ts).
      if (scenario.only === 'phone') test(scenario.name, { tag: '@phone' }, shot);
      else test(scenario.name, shot);
    }
  });
}

test("the toggle's dark theme", async ({ page }) => {
  await prepare(page, 'light');
  await page.goto('/');
  await collectionIn(page);
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await shoot(page, 'home-toggled-dark');
});
