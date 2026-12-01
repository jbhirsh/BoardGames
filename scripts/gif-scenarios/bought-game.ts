// "We bought it" (#375): the owner moves a wishlist game to Coming Soon from
// its dialog, looks at it under Coming Soon, then opens its pencil, ticks
// It's arrived and saves, and it joins the collection.
//
//   npm run pr-gif -- scripts/gif-scenarios/bought-game.ts
//
// The page is signed in as the owner, and the API's answers are the e2e
// stubs' (e2e/games.ts): the games query answers by where the stub holds
// Lost Cities, which the two moves change. It needs this change's
// buttons, so main's recording ("before") fails and PR GIFs leaves it out.
import { GAMES_ANSWER, movedAnswer } from '../../e2e/games.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Lost Cities';
const ID = 'lost-cities';

export default {
  name: 'bought-game',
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
              arriving: 'December 2',
            }),
      // The moved game's Fill in box asks for its draft (#391): none.
      WriteUpDraft: () => ({ writeUpDraft: null }),
      MoveGame: ({ to }) => {
        place = to === 'OWNED' ? 'owned' : 'arriving';
        return { moveGame: { id: ID, status: to } };
      },
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: `We bought ${GAME}` }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(800);
    await clickInShot(page, gif, page.getByRole('button', { name: `We bought ${GAME}` }));
    const sheet = page.getByRole('dialog', { name: `We bought it: ${GAME}` });
    await sheet.waitFor();
    // Strategy is preselected from the wishlist's section; the due date is typed in.
    await page.waitForTimeout(1200);
    await gif.click(page, sheet.getByLabel('When is it due? (optional)'));
    await page.keyboard.type('December 2', { delay: 200 });
    await page.waitForTimeout(600);
    await gif.click(page, sheet.getByRole('button', { name: 'Move to Coming Soon' }));
    await sheet.waitFor({ state: 'hidden' });
    await page.waitForTimeout(1000);
    // Off the wishlist, and under Coming Soon in the collection.
    await clickInShot(page, gif, page.getByRole('button', { name: 'We own' }));
    await page.locator(`#game-${ID}`).getByText('Arriving December 2').waitFor();
    await page.waitForTimeout(1500);
    await clickInShot(page, gif, page.getByRole('button', { name: `Edit ${GAME}` }));
    const details = page.getByRole('dialog', { name: `Change details: ${GAME}` });
    await details.waitFor();
    await page.waitForTimeout(1000);
    await gif.click(page, details.getByRole('checkbox', { name: 'It’s arrived: move it to the shelf' }));
    await page.waitForTimeout(800);
    await gif.click(page, details.getByRole('button', { name: 'Save' }));
    await page.getByRole('region', { name: 'Coming Soon' }).waitFor({ state: 'hidden' });
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
