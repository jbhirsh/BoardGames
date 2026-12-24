// A Coming Soon game's edit sheet (#456): pencil, Where on Coming soon, date, no wishlist.
//
//   npm run pr-gif -- scripts/gif-scenarios/coming-soon-owner.ts
//
// Owner-signed-in, e2e stubs, Lost Cities arriving. main lacks the sheet, so "before" is left out.
import { movedAnswer } from '../../e2e/games.ts';
import { IDLE_SHEET, asOwner, clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Lost Cities';

export default {
  name: 'coming-soon-owner',
  path: '/?v=grid&q=lost%20cities',
  setup: async (page) => {
    await asOwner(page, {
      Games: () => movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat', arriving: '2026-12-24' }),
      ...IDLE_SHEET,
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
