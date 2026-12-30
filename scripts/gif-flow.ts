// PR GIFs showing how to reach a feature by taps from home, on phone and 13-inch desktop. Ending waits on
// something only the feature shows, so a wrong page fails. Steps name the new control first, then main's, so
// "before" replays where possible.
import type { Locator, Page } from '@playwright/test';
import type { Gif, Scenario } from './gif-types.ts';
import { must } from '../shared/must.ts';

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
  return must(found[shown.indexOf(true)]);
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
  await gif.hold(1200);
}

/** Home, the steps, the feature's element, then an optional closing move. */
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
      await gif.hold(1200);
      for (const step of steps) await move(page, gif, step);
      await firstShown(page, end);
      await gif.hold(2200);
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
