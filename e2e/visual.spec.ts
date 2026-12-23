import type { Page } from '@playwright/test';
import { axeAfterEach, axeViolations, describeViolations } from './axe-check';
import { test } from './fixtures';
import { layoutAfterEach } from './layout-check';
import { motionAfterEach } from './motion-check';
import { SCENARIOS, prepare, settle, shoot, whyOf } from './visual';

// And checked for motion that ignores the reduced-motion setting (e2e/motion-check.ts).
motionAfterEach(test);
layoutAfterEach(test);

// Every screen, in both themes (dark first), on the desktop and on the
// iPhone: the visual-* projects in playwright.config.ts both run this one
// file, so no state can be shot on one viewport alone unless its scenario
// says `only` (see visual.ts).
//
// Each state is opened once: shot in dark, then in light after the open page's
// colour scheme is switched (the app follows the system's setting live), which
// saves running a scenario's clicks twice. Both shots come first and axe's
// scans after (e2e/axe-check.ts): a scan moves sticky bars out of place to
// measure them, so one before the light shot would change it. The light scan
// runs in the test; the dark one, and the keyboard walk, in axeAfterEach, on
// the page the test ends on.

/**
 * Switches the open page's colour scheme and waits until its colours have arrived: frames pass until two
 * in a row have no colour transition running, which the page starts on the frame after the switch and
 * keeps starting while its parts catch up. A shot or a scan taken sooner read the old colours (a light
 * shot on a loaded runner, dark text on the dark page).
 */
async function switchTheme(page: Page, colorScheme: 'light' | 'dark'): Promise<void> {
  await page.emulateMedia({ colorScheme });
  await page.evaluate(async () => {
    // A frame is one short animation on the document's timeline, which keeps running where a test has
    // stopped the page's clock (the table timer's) and requestAnimationFrame never comes.
    const ours = new Set<Animation>();
    const frame = async () => {
      const tick = document.documentElement.animate([], 1);
      ours.add(tick);
      await tick.finished;
    };
    const running = () =>
      document
        .getAnimations()
        .some(
          (a) => !ours.has(a) && a.effect?.getComputedTiming().iterations !== Infinity && a.playState === 'running',
        );
    for (let still = 0; still < 2;) {
      await frame();
      still = running() ? 0 : still + 1;
    }
  });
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
  const why = { type: 'why', description: whyOf(scenario.name) };
  if (scenario.only === 'phone') test(scenario.name, { tag: '@phone', annotation: why }, bothThemes);
  else test(scenario.name, { annotation: why }, bothThemes);
}
