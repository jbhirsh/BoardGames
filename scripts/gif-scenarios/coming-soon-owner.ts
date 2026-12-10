// A Coming Soon game's edit sheet (#456), as the owner opens it: the pencil on the card, the same sheet as the
// wishlist's with Where on Coming soon and the date it arrives, and the wishlist no longer there to go back to.
//
//   npm run pr-gif -- scripts/gif-scenarios/coming-soon-owner.ts
//
// The page is signed in as the owner, and the API's answers are the e2e stubs' (e2e/games.ts), with Lost Cities
// on its way. It needs this change's sheet, so main's recording ("before") fails and PR GIFs leaves it out.
import { movedAnswer } from '../../e2e/games.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Lost Cities';

export default {
  name: 'coming-soon-owner',
  path: '/?v=grid&q=lost%20cities',
  setup: async (page) => {
    await asOwner(page, {
      Games: () => movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat', arriving: '2026-12-24' }),
      WriteUpDraft: () => ({ writeUpDraft: null }),
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: `Edit ${GAME}` }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, page.getByRole('button', { name: `Edit ${GAME}` }));
    const sheet = page.getByRole('dialog', { name: `Edit ${GAME}` });
    await sheet.getByLabel('Arrives').waitFor();
    await page.waitForTimeout(2500);
    await gif.click(page, sheet.getByRole('radio', { name: 'Collection' }));
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
