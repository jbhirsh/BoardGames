// Moving a game in the one edit sheet (#456): the owner opens a wishlist
// game's pencil, switches Where to Coming soon, sets its date and saves, looks
// at it under Coming Soon, then opens its pencil again, switches Where to
// Collection and saves, and it joins the collection.
//
//   npm run pr-gif -- scripts/gif-scenarios/move-game.ts
//
// The page is signed in as the owner, and the API's answers are the e2e
// stubs' (e2e/games.ts): the games query answers by where the stub holds
// Lost Cities, which the two moves change. It needs this change's sheet, so
// main's recording ("before") fails and PR GIFs leaves it out.
import { GAMES_ANSWER, movedAnswer } from '../../e2e/games.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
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
    await page.getByRole('button', { name: `Edit ${GAME}` }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(800);
    await clickInShot(page, gif, page.getByRole('button', { name: `Edit ${GAME}` }));
    const sheet = page.getByRole('dialog', { name: `Edit ${GAME}` });
    await sheet.waitFor();
    await page.waitForTimeout(1200);
    // Where, then the date it arrives, set on the date field behind the Arrives row (a tap on it opens the system's date picker, which would cover Save).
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
