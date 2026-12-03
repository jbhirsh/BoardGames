// Who goes first (#422): the cards, flipped one at a time until the 1st shows.
//
//   npm run pr-gif -- scripts/gif-scenarios/first-player-cards.ts
import { clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'first-player-cards',
  path: '/first/poetry-for-neanderthals',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Spin' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(800);
    await clickInShot(page, gif, page.getByRole('button', { name: /Way to pick/ }));
    await page.waitForTimeout(800);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Cards' }));
    await page.waitForTimeout(1000);
    for (let card = 1; card <= 4; card++) {
      const face = page.getByRole('button', { name: `Card ${card}, face down` });
      if (!(await face.isEnabled().catch(() => false))) break;
      await clickInShot(page, gif, face);
      await page.waitForTimeout(900);
    }
    await page.waitForTimeout(2000);
  },
} satisfies Scenario;
