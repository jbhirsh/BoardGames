import { test, expect } from './fixtures';
import { CORE, GRID, MORE, TOOLS, collectionIn, prepare, shoot } from './visual';

// Every state in both themes, in desktop Safari (see visual.ts), which
// covers every style the app has. Every shot is one screen.
for (const theme of ['light', 'dark'] as const) {
  test.describe(`${theme} theme`, () => {
    for (const scenario of [...MORE, ...TOOLS]) {
      test(scenario.name, async ({ page }) => {
        await prepare(page, theme);
        await scenario.open(page);
        await shoot(page, `${scenario.name}-${theme}`);
      });
    }

    // The core pages in the dark theme; visual.spec.ts and
    // visual-desktop.spec.ts have them light.
    if (theme === 'dark') {
      for (const scenario of [...CORE, ...GRID]) {
        test(scenario.name, async ({ page }) => {
          await prepare(page, theme);
          await scenario.open(page);
          await shoot(page, `${scenario.name}-${theme}`);
        });
      }
    }

    // The foot of each long page, one screen like every other shot (the top
    // of each is in CORE and GRID): a whole-page capture runs 3800px tall
    // (ci#247).
    for (const [name, url] of [
      ['home-list-foot', '/'],
      ['home-grid-foot', '/?v=grid'],
      ['wishlist-foot', '/?c=want'],
    ] as const) {
      test(name, async ({ page }) => {
        await prepare(page, theme);
        await page.goto(url);
        await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
        await collectionIn(page);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await shoot(page, `${name}-${theme}`);
      });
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
