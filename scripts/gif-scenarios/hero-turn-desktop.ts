// The hero's row turning to an open game and rolling on as it closes (#888).
//
//   npm run pr-gif -- scripts/gif-scenarios/hero-turn-desktop.ts
//
// main leaves the row where it is, so "before" takes the same taps.
// The wide list is a table, with no heading for a game's name.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'hero-turn-desktop',
  path: '/',
  viewport: { width: 1470, height: 956 },
  ready: async (page) => {
    await page.getByRole('button', { name: 'More about Azul' }).waitFor({ state: 'attached' });
  },
  play: async (page, gif) => {
    for (const name of ['Azul', '7 Wonders']) {
      await gif.hold(1000);
      await gif.click(page, page.getByRole('button', { name: `More about ${name}`, exact: true }));
      await gif.hold(2200);
      await gif.click(page, page.getByRole('dialog').getByRole('button', { name: 'Close' }));
      await gif.hold(1600);
    }
  },
} satisfies Scenario;
