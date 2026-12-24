// Moving a game in the edit sheet (#456): wishlist to Coming soon with a date,
// then to Collection.
//
//   npm run pr-gif -- scripts/gif-scenarios/move-game.ts
//
// Owner-signed-in, e2e stubs tracking Lost Cities. main lacks the sheet, so
// "before" is left out.
import { GAMES_ANSWER, movedAnswer } from '../../e2e/games.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
import { openEditSheet, waitForEditButton } from '../gif-steps.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Lost Cities';
const ID = 'lost-cities';

export default {
  name: 'move-game',
  path: '/?c=want&v=grid&q=lost%20cities',
  // The owner's session, and the games query, which answers by where the move has taken the game.
  setup: async (page) => {
    let place: 'wanted' | 'arriving' | 'owned' = 'wanted';
    await asOwner(page, {
      Games: () =>
        place === 'wanted'
          ? GAMES_ANSWER
          : movedAnswer(ID, {
              status: place === 'arriving' ? 'ARRIVING' : 'OWNED',
              group: 'strat',
              arriving: '2026-12-24',
            }),
      // The sheet's Long description row asks for the game's draft (#456): none.
      WriteUpDraft: () => ({ writeUpDraft: null }),
      EditGame: ({ id, game }) => ({ editGame: { id, name: game } }),
      MoveGame: ({ to }) => {
        place = to === 'OWNED' ? 'owned' : 'arriving';
        return { moveGame: { id: ID, status: to } };
      },
    });
  },
  ready: async (page) => {
    await waitForEditButton(page, GAME);
  },
  play: async (page, gif) => {
    const sheet = await openEditSheet(page, gif, GAME);
    await page.waitForTimeout(1200);
    // Where, then the date, set on the field directly: tapping Arrives opens a picker covering Save.
    await gif.click(page, sheet.getByRole('radio', { name: 'Coming soon' }));
    await page.waitForTimeout(800);
    await sheet.getByLabel('Arrives').fill('2026-12-24');
    await page.waitForTimeout(1200);
    await gif.click(page, sheet.getByRole('button', { name: 'Save' }));
    await sheet.waitFor({ state: 'hidden' });
    await page.waitForTimeout(1000);
    // Off the wishlist, and under Coming Soon in the collection.
    await clickInShot(page, gif, page.getByRole('button', { name: 'Collection', exact: true }));
    await page
      .getByRole('region', { name: 'Coming Soon' })
      .getByRole('button', { name: `${GAME}: arriving Dec 24` })
      .waitFor();
    await page.waitForTimeout(1500);
    await clickInShot(page, gif, page.getByRole('button', { name: `Edit ${GAME}` }));
    const here = page.getByRole('dialog', { name: `Edit ${GAME}` });
    await here.waitFor();
    await page.waitForTimeout(1000);
    await gif.click(page, here.getByRole('radio', { name: 'Collection' }));
    await page.waitForTimeout(800);
    await gif.click(page, here.getByRole('button', { name: 'Save' }));
    await page.getByRole('region', { name: 'Coming Soon' }).waitFor({ state: 'hidden' });
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
