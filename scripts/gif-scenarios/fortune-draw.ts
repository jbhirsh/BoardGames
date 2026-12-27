// Pick for us as a fortune draw: cards dealt face down, and a filter that deals
// again. One card turned over, then another draw.
//
//   npm run pr-gif -- scripts/gif-scenarios/fortune-draw.ts
//
// main's Pick for us spins to a game, so "before" shows it picking twice.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'fortune-draw',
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
    // Long enough for the deal to land and the light to cross the cards.
    await gif.hold(2500);
    await gif.clickInShot(page, dialog.getByRole('button', { name: '4 players' }));
    await gif.hold(2000);
    await gif.clickInShot(page, dialog.getByRole('button', { name: 'Flip card 2 of 5' }));
    await gif.hold(3500);
    await gif.clickInShot(page, dialog.getByRole('button', { name: 'Deal again' }));
    await gif.hold(2000);
    await gif.clickInShot(page, dialog.getByRole('button', { name: 'Flip card 4 of 5' }));
    await gif.hold(3500);
  },
} satisfies Scenario;
