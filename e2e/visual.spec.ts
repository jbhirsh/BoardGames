import type { Page } from '@playwright/test';
import { axeAfterEach } from './axe-check';
import { test } from './fixtures';
import { SCENARIOS, prepare, shoot, whyOf } from './visual';

// Every state a visual test ends on is also scanned by axe (e2e/axe-check.ts).
axeAfterEach(test);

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
      const why = { type: 'why', description: whyOf(scenario.name) };
      if (scenario.only === 'phone') test(scenario.name, { tag: '@phone', annotation: why }, shot);
      else test(scenario.name, { annotation: why }, shot);
    }
  });
}
