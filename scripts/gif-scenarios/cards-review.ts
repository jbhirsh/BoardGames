// A game's drafted cards, reviewed (#517): the owner opens Lost Cities' edit sheet, taps Generate setup and score,
// the review sheet opens on the drafts, expands Scoring Rules and approves it alone, then taps Approve all, and
// the sheet's row says Created.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-review.ts
//
// The page is signed in as the owner, and the API's answers are the e2e stubs' (e2e/cards.ts): Generate drafts the
// three parts and each Approve stores them, with nothing paid. It needs this change's sheet, so main's recording
// ("before") fails and PR GIFs leaves it out.
import { movedAnswer } from '../../e2e/games.ts';
import { SCOREBOARD, owned, threeParts } from '../../e2e/cards.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Lost Cities';

export default {
  name: 'cards-review',
  path: '/?v=grid&q=lost%20cities',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    let stored: ReturnType<typeof owned>[] = [];
    await asOwner(page, {
      Games: () => movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }),
      WriteUpDraft: () => ({ writeUpDraft: null }),
      // Where the rulebook's Fill in run stands: no run.
      FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
      GameCards: () => ({ gameCards: stored }),
      GenerateGameCards: () => {
        stored = threeParts(SCOREBOARD, 'draft');
        return { generateGameCards: { cards: stored, kept: [], notStored: [], unsourced: [] } };
      },
      SaveGameCard: ({ kind, body, approve }) => {
        const saved = owned(kind as 'setup', JSON.parse(String(body)), approve ? 'approved' : 'draft');
        stored = stored.map((c) => (c.kind === kind ? saved : c));
        return { saveGameCard: saved };
      },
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
    await gif.click(page, sheet.getByRole('button', { name: 'Generate setup and score' }));
    const review = page.getByRole('dialog', { name: `Review cards for ${GAME}` });
    await review.waitFor();
    await page.waitForTimeout(1800);
    await gif.click(page, review.getByRole('button', { name: /^Scoring Rules/ }));
    await review.getByRole('button', { name: 'Approve rules' }).waitFor();
    await page.waitForTimeout(1500);
    await gif.click(page, review.getByRole('button', { name: 'Approve rules' }));
    await review
      .getByRole('button', { name: /^Scoring Rules/ })
      .getByText(/Approved/)
      .waitFor();
    await page.waitForTimeout(1200);
    await gif.click(page, review.getByRole('button', { name: 'Approve all' }));
    await review.getByText('Approved. Visitors see these.').waitFor();
    await page.waitForTimeout(1500);
    await gif.click(page, review.getByRole('button', { name: 'Close' }));
    await review.waitFor({ state: 'hidden' });
    await sheet
      .getByRole('status')
      .filter({ hasText: /Created/ })
      .waitFor();
    await page.waitForTimeout(2000);
  },
} satisfies Scenario;
