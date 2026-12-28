import type { Page } from '@playwright/test';
import { axeAfterEach, axeViolations, describeViolations } from './axe-check';
import { test } from './fixtures';
import { layoutAfterEach } from './layout-check';
import { motionAfterEach } from './motion-check';
import { SCENARIOS, prepare, settle, shoot, walkedIn, whyOf } from './visual';

// And checked for motion that ignores the reduced-motion setting (e2e/motion-check.ts).
motionAfterEach(test);
layoutAfterEach(test);

// Every screen, dark then light, desktop and iPhone, unless a scenario says `only` (visual.ts).
// Both shots come before axe's scans, which move sticky bars. Dark scan and keyboard walk run
// in axeAfterEach.

/**
 * Switches color scheme with transitions off. Left on, src/index.css's reduced-motion rule eases
 * every element, over slow frames that run a test out of time.
 */
async function switchTheme(page: Page, colorScheme: 'light' | 'dark'): Promise<void> {
  const off = await page.evaluateHandle(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('*, *::before, *::after { transition: none !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return sheet;
  });
  await page.emulateMedia({ colorScheme });
  // One frame first, so the app's own reaction to the new scheme (TintedHeader) lands with them off.
  // A timeline animation, since a stopped clock never fires requestAnimationFrame.
  await off.evaluate(async (sheet) => {
    await document.documentElement.animate([], 1).finished;
    // New styles are in before the sheet goes, so nothing eases from the old ones.
    void getComputedStyle(document.body).color;
    document.documentElement.getBoundingClientRect();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
  });
  await off.dispose();
  await settle(page);
}

/** Fails the test with every rule axe finds broken on the page as it is. */
async function scan(page: Page): Promise<void> {
  const found = await axeViolations(page);
  if (found.length) throw new Error(`axe found ${found.length} broken rule(s):\n${describeViolations(found)}`);
}

axeAfterEach(test);

for (const scenario of SCENARIOS) {
  const bothThemes = async ({ page }: { page: Page }) => {
    // Two shots and two scans: the 30 s a test had for one theme, twice over.
    test.setTimeout(60_000);
    await prepare(page, 'dark');
    await scenario.open(page);
    await shoot(page, `${scenario.name}-dark`);
    await switchTheme(page, 'light');
    await shoot(page, `${scenario.name}-light`);
    await scan(page);
    // the page ends dark, where axeAfterEach scans it once more and walks it with the keyboard
    await switchTheme(page, 'dark');
  };
  // A phone-only state is tagged, and the desktop project leaves out what
  // carries the tag (playwright.config.ts).
  const whole = walkedIn(scenario.name);
  const annotation = [
    { type: 'why', description: whyOf(scenario.name) },
    ...(whole ? [{ type: 'keys-walked-in', description: whole }] : []),
  ];
  if (scenario.only === 'phone') test(scenario.name, { tag: '@phone', annotation }, bothThemes);
  else test(scenario.name, { annotation }, bothThemes);
}
