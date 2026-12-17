// A rule that cites several rulebook quotes (#594): the owner opens Lost Cities' review sheet, expands Scoring
// Rules, and taps "2 more quotes" to open the folded two.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-quotes.ts
//
// The page is signed in as the owner, and the API's answers are the e2e stubs' (e2e/cards.ts), with nothing paid.
// It needs this change's fold, so main's recording ("before") fails and PR GIFs leaves it out.
import { movedAnswer } from '../../e2e/games.ts';
import { SCORING_QUOTES, owned } from '../../e2e/cards.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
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
      WriteUpDraft: () => ({ writeUpDraft: null }),
      FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
      GameCards: () => ({ gameCards: [owned('scoring', SCORING_QUOTES, 'draft')] }),
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: `Edit ${GAME}` }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, page.getByRole('button', { name: `Edit ${GAME}` }));
    const sheet = page.getByRole('dialog', { name: `Edit ${GAME}` });
    await sheet.waitFor();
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
