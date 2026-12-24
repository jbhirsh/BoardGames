// A rule citing several quotes (#594): the owner expands Lost Cities' Scoring Rules and taps "2 more quotes".
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-quotes.ts
//
// Owner-signed-in, e2e stubs, nothing paid. main lacks the fold, so "before" is left out.
import { movedAnswer } from '../../e2e/games.ts';
import { SCORING_QUOTES, owned } from '../../e2e/cards.ts';
import { IDLE_SHEET, asOwner } from '../gif-shots.ts';
import { editButtonReady, openEditSheet } from '../gif-steps.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Lost Cities';

export default {
  name: 'cards-quotes',
  path: '/?v=grid&q=lost%20cities',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await asOwner(page, {
      Games: () => movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }),
      ...IDLE_SHEET,
      GameCards: () => ({ gameCards: [owned('scoring', SCORING_QUOTES, 'draft')] }),
    });
  },
  ready: editButtonReady(GAME),
  play: async (page, gif) => {
    const sheet = await openEditSheet(page, gif, GAME, 1200);
    await page.waitForTimeout(1200);
    await gif.click(page, sheet.getByRole('button', { name: 'Review', exact: true }));
    const review = page.getByRole('dialog', { name: `Review cards for ${GAME}` });
    await review.waitFor();
    await page.waitForTimeout(1500);
    await gif.click(page, review.getByRole('button', { name: /^Scoring Rules/ }));
    await review.getByText('2 more quotes').waitFor();
    await page.waitForTimeout(1500);
    await gif.click(page, review.getByText('2 more quotes'));
    await review.getByText('Points are counted at the start of your turn.').waitFor();
    await page.waitForTimeout(2000);
  },
} satisfies Scenario;
