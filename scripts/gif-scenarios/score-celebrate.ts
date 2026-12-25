// A finished score screen (ci#399). The crown drops onto the winner.
// A tap on the panel drops it again, with confetti behind the words.
//
//   npm run pr-gif -- scripts/gif-scenarios/score-celebrate.ts
import { clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'score-celebrate',
  path: '/score/love-letter',
  viewport: { width: 402, height: 681 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Start', exact: true }).waitFor();
  },
  play: async (page, gif) => {
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start', exact: true }));
    await clickInShot(page, gif, page.getByRole('button', { name: /^Set Player 1 to \d+ tokens$/ }).last());
    await page.getByText('Player 1 wins.').waitFor();
    // main's banner has nothing to tap: hold its still result.
    if (gif.side === 'before') return page.waitForTimeout(2000);
    // Holds a frame or two for whoever watches: the crown falls, then the confetti.
    await page.waitForTimeout(2500);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Celebrate again' }));
    await page.waitForTimeout(2500);
  },
} satisfies Scenario;
