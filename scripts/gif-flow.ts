// The PR GIFs that show how to get to a feature: from the home page, by taps, to the feature, on a phone and on a
// 13-inch desktop (scripts/gif-scenarios/flow-*.ts, one line each). A flow ends by waiting for something only its
// feature shows, so a recording that never gets there fails instead of passing as a GIF of the wrong page.
//
// A step names every way to reach its control, the new page's first and main's after it, so main's recording
// ("before") plays the same flow on the old page where it can, and PR GIFs leaves it out where it can't.
import type { Locator, Page } from '@playwright/test';
import type { Gif, Scenario } from './gif-types.ts';

/** A control, found on the page. */
export type Pick = (page: Page) => Locator;

/** One move: tap the first of these that shows up, or type into it. */
export type Step = { tap: Pick[] } | { fill: Pick[]; text: string };

/** The phone's viewport, and a 13-inch MacBook's. */
export const SCREENS = {
  phone: { width: 402, height: 874 },
  desktop: { width: 1470, height: 956 },
} as const;

/** The first of these, in order, that is on the page, waiting for one to show up. */
async function firstShown(page: Page, picks: Pick[]): Promise<Locator> {
  const found = picks.map((pick) => pick(page).first());
  await Promise.any(found.map((locator) => locator.waitFor({ timeout: 10_000 }))).catch(() => {
    throw new Error(`none of ${found.map(String).join(' | ')} showed up at ${page.url()}`);
  });
  const shown = await Promise.all(found.map((locator) => locator.isVisible()));
  return found[shown.indexOf(true)]!;
}

async function move(page: Page, gif: Gif, step: Step): Promise<void> {
  if ('fill' in step) {
    const field = await firstShown(page, step.fill);
    await gif.click(page, field);
    await page.keyboard.type(step.text, { delay: 200 });
  } else {
    const control = await firstShown(page, step.tap);
    await control.scrollIntoViewIfNeeded();
    await gif.click(page, control);
  }
  await page.waitForTimeout(1200);
}

/** A flow's scenario: the home page, the steps, the feature's own element on screen, then an optional last move (closing it). */
export function flow(
  name: string,
  screen: keyof typeof SCREENS,
  steps: Step[],
  end: Pick[],
  finish?: (page: Page, gif: Gif) => Promise<void>,
): Scenario {
  return {
    name: `flow-${name}-${screen}`,
    path: '/',
    viewport: SCREENS[screen],
    colorScheme: 'dark',
    ready: async (page) => {
      await page.getByRole('heading', { level: 1 }).first().waitFor();
    },
    play: async (page, gif) => {
      await page.waitForTimeout(1200);
      for (const step of steps) await move(page, gif, step);
      await firstShown(page, end);
      await page.waitForTimeout(2200);
      await finish?.(page, gif);
    },
  };
}

/** The search box, to find a game by name. */
const search: Pick = (page) => page.getByPlaceholder('Search games...');

/** Find a game and open its play page: type its name, tap its Play link. */
export function toGame(game: string): Step[] {
  return [
    { fill: [search], text: game },
    { tap: [(page) => page.getByRole('link', { name: `Play ${game}`, exact: true })] },
  ];
}
