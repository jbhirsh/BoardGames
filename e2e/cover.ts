import { expect, type Page } from '@playwright/test';

/** Turns motion on and notes each view transition of a growing pop-up that the browser ran. */
export async function watchCovers(page: Page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { covers: seen });
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((arg: StartViewTransitionOptions) => {
      const way = document.documentElement.dataset.cover as 'open' | 'shut' | undefined;
      const transition = start(arg);
      // Noted only once the browser has both pictures: a skipped one rejects.
      if (way) {
        void transition.ready.then(
          () => seen.push(way),
          () => seen.push('skipped'),
        );
      }
      return transition;
    }) as typeof document.startViewTransition;
  });
}

export const covers = (page: Page) => page.evaluate(() => (window as unknown as { covers: string[] }).covers);

/** Waits for a cover transition of this kind, then for its pictures to go. */
export async function expectCover(page: Page, kind: 'open' | 'shut', after: () => Promise<unknown>) {
  const before = (await covers(page)).length;
  await after();
  // A transition's pictures can take seconds on a busy runner.
  await expect.poll(async () => (await covers(page)).slice(before), { timeout: 20_000 }).toEqual([kind]);
  await settled(page);
}

/** No pictures left, no row still lifted, and nothing of ours still animating. */
export async function settled(page: Page) {
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some((a) => (a.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition')),
  );
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('[data-lifted]').length)).toBe(0);
}
