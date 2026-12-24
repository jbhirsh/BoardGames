import type { Page } from '@playwright/test';
import { axeAfterEach, axeViolations, describeViolations } from './axe-check';
import { test } from './fixtures';
import { layoutAfterEach } from './layout-check';
import { motionAfterEach } from './motion-check';
import { SCENARIOS, prepare, settle, shoot, whyOf } from './visual';

// And checked for motion that ignores the reduced-motion setting (e2e/motion-check.ts).
motionAfterEach(test);
layoutAfterEach(test);

// Every screen, dark then light, desktop and iPhone, unless a scenario says `only` (visual.ts).
// Both shots come before axe's scans, which move sticky bars. Dark scan and keyboard walk run
// in axeAfterEach.

/**
 * Switches color scheme and waits for two frames without color transitions, or a shot or scan
 * reads old colors.
 */
async function switchTheme(page: Page, colorScheme: 'light' | 'dark'): Promise<void> {
  await page.emulateMedia({ colorScheme });
  await page.evaluate(async () => {
    // Uses a timeline animation as a frame, since a stopped clock never fires requestAnimationFrame.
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
