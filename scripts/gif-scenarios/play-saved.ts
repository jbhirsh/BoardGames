// A finished game saving to the play log (#627): "Saved to the log" with
// Undo, then a second win undone.
//
//   npm run pr-gif -- scripts/gif-scenarios/play-saved.ts
//
// Owner-signed-in, stubbed. main lacks the line, so "before" is left out.
import { asOwner } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'play-saved',
  path: '/score/love-letter',
  viewport: { width: 402, height: 874 },
  setup: async (page) => {
    await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
    await asOwner(page, {
      LogPlay: (v) => ({ logPlay: { id: (v.play as { id: string }).id } }),
      DeletePlay: () => ({ deletePlay: true }),
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: 'Start', exact: true }).waitFor();
  },
  play: async (page, gif) => {
    for (const [i, name] of ['Ana', 'Ben'].entries()) await page.getByLabel(`Player ${i + 1} name`).fill(name);
    await gif.clickInShot(page, page.getByRole('button', { name: 'Start', exact: true }));
    await gif.clickInShot(page, page.getByRole('button', { name: 'Set Ben to 2 tokens' }));
    await gif.clickInShot(page, page.getByRole('button', { name: /^Set Ana to \d+ tokens$/ }).last());
    await page.getByText('Saved to the log').waitFor();
    // Long enough to see it fade.
    await page.waitForTimeout(4500);
    await gif.clickInShot(page, page.getByRole('button', { name: 'New game' }));
    await gif.clickInShot(page, page.getByRole('dialog').getByRole('button', { name: 'Start over' }));
    // New game asks for the players again, as they were.
    await gif.clickInShot(page, page.getByRole('button', { name: 'Start', exact: true }));
    await gif.clickInShot(page, page.getByRole('button', { name: /^Set Ben to \d+ tokens$/ }).last());
    await page.getByText('Saved to the log').waitFor();
    await gif.clickInShot(page, page.getByRole('button', { name: 'Undo saving to the log' }));
    await page.getByText('Taken off the log').waitFor();
    await page.waitForTimeout(4000);
  },
} satisfies Scenario;
