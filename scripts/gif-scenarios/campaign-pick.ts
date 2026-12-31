// The Campaign tab's castle and game rows pick one game together. A window opens its row, and a row
// rings its window.
//
//   npm run pr-gif -- scripts/gif-scenarios/campaign-pick.ts
//
// Owner-signed-in, stubbed.
import { asReturningOwner, loggedPlay } from '../gif-plays.ts';
import type { Scenario } from '../gif-types.ts';

/** Game 1 won, then Game 2 lost. */
const plays = [
  { ...loggedPlay(0, 'hogwarts-battle', 7, ['Dana', 'Priya'], []), chapter: 'game-2', houseRules: [] },
  { ...loggedPlay(1, 'hogwarts-battle', 14, ['Dana', 'Priya'], ['Dana', 'Priya']), chapter: 'game-1', houseRules: [] },
];

export default {
  name: 'campaign-pick',
  path: '/campaign/hogwarts-battle',
  viewport: { width: 1470, height: 956 },
  setup: async (page) => {
    await asReturningOwner(page, {
      Plays: () => ({ plays }),
      CampaignStart: () => ({ campaignStart: null }),
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: /^Game 6/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1500);
    await gif.clickInShot(page, page.locator('g[data-window="game-6"]'));
    await gif.hold(2000);
    await gif.clickInShot(page, page.getByRole('button', { name: /^Game 4/ }));
    await gif.hold(2000);
    await gif.clickInShot(page, page.getByRole('button', { name: /^Game 1/ }));
    await gif.hold(2500);
  },
} satisfies Scenario;
