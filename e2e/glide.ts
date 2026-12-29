import { expect, type Page } from '@playwright/test';

/** Turns motion on and notes each view transition the page shows, by the kind <html> says it is. */
export async function watchGlides(page: Page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { glides: seen });
    // Noted too: the look taken off while the pictures are still up, which starts them over, old ones and all.
    new MutationObserver((changes) => {
      for (const { target } of changes) {
        const up = document
          .getAnimations()
          .some((a) => (a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition'));
        if (up && !(target as HTMLElement).dataset.gliding) seen.push('cut short');
      }
    }).observe(document, { subtree: true, attributeFilter: ['data-gliding'] });
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((arg: StartViewTransitionOptions) => {
      const transition = start(arg);
      // Noted only once the browser has both pictures: a skipped one rejects.
      void transition.ready.then(
        () => seen.push(document.documentElement.dataset.gliding ?? 'other'),
        () => {},
      );
      return transition;
    }) as typeof document.startViewTransition;
  });
}

const glides = (page: Page) => page.evaluate(() => (window as unknown as { glides: string[] }).glides);

/** Resolves while a move is under way, for a letter typed into one. */
export const underWay = (page: Page) => page.waitForFunction(() => document.documentElement.dataset.gliding);

/** Waits for a new glide of this type, and for it to end. */
export async function expectGlide(page: Page, type: 'glide' | 'flip', after: () => Promise<void>) {
  const before = (await glides(page)).length;
  await after();
  await expect.poll(async () => (await glides(page)).slice(before).includes(type)).toBe(true);
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some((a) => (a.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition')),
  );
  // The look is taken off a frame or so later.
  await page.waitForFunction(() => !document.documentElement.dataset.gliding);
  expect(await glides(page)).not.toContain('cut short');
}

/** The games' names in the list's order. */
export async function names(page: Page): Promise<string[]> {
  const buttons = page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: /^More about / });
  await expect(buttons.first()).toBeAttached();
  return buttons.evaluateAll((all) =>
    all.map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').replace('More about ', '')),
  );
}
