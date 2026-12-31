// The hero's row turning to an open game and rolling on as it closes (#888).
//
//   npm run pr-gif -- scripts/gif-scenarios/hero-turn.ts
//
// main leaves the row where it is, so "before" takes the same taps.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'hero-turn',
  path: '/',
  viewport: { width: 402, height: 874 },
  ready: async (page) => {
    await page.getByRole('button', { name: 'More about Azul' }).waitFor({ state: 'attached' });
  },
  play: async (page, gif) => {
    for (const name of ['Azul', '7 Wonders']) {
      await gif.hold(1000);
      await gif.click(page, page.getByRole('heading', { name }));
      await gif.hold(2200);
      await gif.click(page, page.getByRole('dialog').getByRole('button', { name: 'Close' }));
      await gif.hold(1600);
    }
  },
} satisfies Scenario;
