// What the GIF scenarios of Pick for us's three ways share: open the sheet and take a way.
//
// main's Pick for us has no sheet: it spins to a game, so "before" shows it picking twice.
import type { Locator, Page } from '@playwright/test';
import type { Gif, Scenario } from './gif-types.ts';

/** A scenario at phone size that takes `way` from the sheet, then plays `then` in its dialog. */
export function pickScenario(
  name: string,
  way: 'Spotlight' | 'Slot machine' | 'Fortune cards',
  then: (page: Page, gif: Gif, dialog: Locator) => Promise<void>,
): Scenario {
  return {
    name,
    path: '/',
    viewport: { width: 402, height: 874 },
    ready: async (page) => {
      await page.getByRole('button', { name: 'Pick for us' }).waitFor();
    },
    play: async (page, gif) => {
      await gif.hold(1000);
      await gif.clickInShot(page, page.getByRole('button', { name: 'Pick for us' }));
      const dialog = page.getByRole('dialog');
      if (gif.side === 'before') {
        const again = dialog.getByRole('button', { name: 'Pick again' });
        await again.waitFor();
        await gif.hold(2000);
        await gif.clickInShot(page, again);
        await again.waitFor();
        return gif.hold(2500);
      }
      await gif.hold(2000);
      await gif.clickInShot(page, dialog.getByRole('button', { name: way }));
      await then(page, gif, dialog);
    },
  };
}

/** A spin takes up to 20 seconds; the result's button says it has landed. */
export async function landed(gif: Gif, dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: 'Spin again' }).waitFor({ timeout: 25_000 });
  await gif.hold(3000);
}
