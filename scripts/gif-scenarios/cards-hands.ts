// A stored partnership card with no seats (#575), as Euchre's is: Start on the two partnerships, then a
// hand where the team that chose trump takes two tricks, so the other side scores, and a second one won.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-hands.ts
//
// The API's answers are the e2e stubs' (e2e/cards.ts) with Euchre's card from test-fixtures/score-pads.json
// on Fixture Quest, which has no code card. It needs this change's pages, so main's recording ("before")
// fails and PR GIFs leaves it out.
import pads from '../../test-fixtures/score-pads.json' with { type: 'json' };
import { QUEST, SCORING, SETUP, withCards } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import type { Scenario } from '../gif-types.ts';

const ANSWER = withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', pads['card-deck|euchre|calculator']]);

export default {
  name: 'cards-hands',
  path: `/score/${QUEST}`,
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await answerGames(page, ANSWER);
  },
  ready: async (page) => {
    await page.getByRole('region', { name: 'Partnerships' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('button', { name: 'Start' }));
    const trump = page.getByRole('group', { name: 'Who chose trump?' });
    const tricks = page.getByRole('group', { name: 'Tricks they took' });
    for (const [hand, took] of [
      [1, '2'],
      [2, '3'],
    ] as const) {
      await gif.click(page, trump.getByRole('button', { name: 'Team 1' }));
      await gif.click(page, tricks.getByRole('button', { name: took }));
      await page.waitForTimeout(800);
      await gif.click(page, page.getByRole('button', { name: `Add hand ${hand}` }));
      // The next hand's form is up once this one is in the totals.
      await page.getByRole('heading', { name: `Hand ${hand + 1}` }).waitFor();
      await page.waitForTimeout(1200);
    }
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
