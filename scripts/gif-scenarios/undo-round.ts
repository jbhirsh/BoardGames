// Undo last round with the next score half typed (#780): the round pad asks before it replaces it.
//
//   npm run pr-gif -- scripts/gif-scenarios/undo-round.ts
//
// The "before" side replaces the typed score at once.
import type { Gif, Scenario } from '../gif-types.ts';

export default {
  name: 'undo-round',
  path: '/score/uno',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  // A round already scored, and the next one half typed.
  ready: async (page) => {
    const out = page.getByRole('group', { name: 'Who went out?' }).getByRole('button', { name: 'Player 1' });
    const score = page.getByRole('spinbutton', { name: 'Player 2' });
    await page.getByRole('button', { name: 'Start' }).click();
    await out.click();
    await score.fill('40');
    await page.getByRole('button', { name: 'Add round 1' }).click();
    await out.click();
    await score.fill('25');
  },
  play: async (page, gif: Gif) => {
    await gif.hold(1500);
    await gif.clickInShot(page, page.getByRole('button', { name: 'Undo last round' }));
    await gif.hold(2000);
    if (gif.side === 'before') return;
    await gif.clickInShot(page, page.getByRole('button', { name: 'Cancel' }));
    await gif.hold(1500);
  },
} satisfies Scenario;
