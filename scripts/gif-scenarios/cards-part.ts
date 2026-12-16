// A game inside a game keeps its own cards (#575): the owner turns Card Deck's card to Euchre with the art's arrow,
// taps the pencil, which opens the cards of Euchre rather than the deck's, and Generate drafts them for Euchre alone.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-part.ts
//
// The page is signed in as the owner, and the API's answers are the e2e stubs' (e2e/cards.ts), with nothing paid.
// It needs this change's part-aware sheet and arrow, so main's recording ("before") fails and PR GIFs leaves it out.
import { SCOREBOARD, allParts } from '../../e2e/cards.ts';
import { asOwner } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'cards-part',
  path: '/?v=grid&q=card%20deck',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    let stored: ReturnType<typeof allParts> = [];
    await asOwner(page, {
      WriteUpDraft: () => ({ writeUpDraft: null }),
      FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
      GameCards: () => ({ gameCards: stored }),
      GenerateGameCards: () => {
        stored = allParts(SCOREBOARD, 'draft');
        return { generateGameCards: { cards: stored, kept: [], notStored: [], unsourced: [] } };
      },
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: 'Next: Euchre' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('button', { name: 'Next: Euchre' }));
    await page.getByRole('button', { name: 'Edit Euchre' }).waitFor();
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('button', { name: 'Edit Euchre' }));
    const sheet = page.getByRole('dialog');
    await sheet.waitFor();
    await page.waitForTimeout(1200);
    await gif.click(page, sheet.getByRole('button', { name: 'Generate setup and score' }));
    const review = page.getByRole('dialog', { name: 'Review cards for Euchre' });
    await review.waitFor();
    await page.waitForTimeout(2000);
  },
} satisfies Scenario;
