// The growing cover (#862) on a phone: a game opened from its row and closed, then from its card.
//
//   npm run pr-gif -- scripts/gif-scenarios/growing-cover.ts
//
// main slides the pop-up up from the bottom, so "before" takes the same taps.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'growing-cover',
  path: '/',
  viewport: { width: 402, height: 874 },
  ready: async (page) => {
    await page.getByRole('button', { name: 'More about Azul' }).waitFor({ state: 'attached' });
  },
  play: async (page, gif) => {
    const open = async () => {
      await gif.hold(1000);
      await gif.click(page, page.getByRole('heading', { name: 'Azul' }));
      await gif.hold(1800);
      await gif.click(page, page.getByRole('dialog').getByRole('button', { name: 'Close' }));
      await gif.hold(1200);
    };
    await open();
    await gif.click(page, page.getByRole('button', { name: 'Show as cards' }));
    await open();
  },
} satisfies Scenario;
