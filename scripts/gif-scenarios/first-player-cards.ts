// Who goes first (#422): the cards, flipped one at a time until the 1st shows.
//
//   npm run pr-gif -- scripts/gif-scenarios/first-player-cards.ts
import { pickWay } from '../gif-steps.ts';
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
    await pickWay(page, gif, 'Cards');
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
