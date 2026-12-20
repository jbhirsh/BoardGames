// A finished game saving itself to the owner's play log (#627): Love Letter's
// winning token, "Saved to the log" with Undo under the win, the line fading
// a few seconds later, then New game and a second win taken off with Undo.
//
//   npm run pr-gif -- scripts/gif-scenarios/play-saved.ts
//
// The page is signed in as the owner, in a browser that was hers (useAuth's
// flag), and the API's answers are stubs. It needs this change's line, so
// main's recording ("before") fails and PR GIFs leaves it out.
import { asOwner, clickInShot } from '../gif-shots.ts';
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
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start', exact: true }));
    await clickInShot(page, gif, page.getByRole('button', { name: 'Set Ben to 2 tokens' }));
    await clickInShot(page, gif, page.getByRole('button', { name: /^Set Ana to \d+ tokens$/ }).last());
    await page.getByText('Saved to the log').waitFor();
    // Long enough to see it fade.
    await page.waitForTimeout(4500);
    await clickInShot(page, gif, page.getByRole('button', { name: 'New game' }));
    await clickInShot(page, gif, page.getByRole('dialog').getByRole('button', { name: 'Start over' }));
    // New game asks for the players again, as they were.
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start', exact: true }));
    await clickInShot(page, gif, page.getByRole('button', { name: /^Set Ben to \d+ tokens$/ }).last());
    await page.getByText('Saved to the log').waitFor();
    await clickInShot(page, gif, page.getByRole('button', { name: 'Undo saving to the log' }));
    await page.getByText('Taken off the log').waitFor();
    await page.waitForTimeout(4000);
  },
} satisfies Scenario;
