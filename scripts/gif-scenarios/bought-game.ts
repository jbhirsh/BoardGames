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
import { operation } from '../gif-setup.ts';
import type { Gif, Scenario } from '../gif-types.ts';
import type { Locator, Page } from '@playwright/test';

const GAME = 'Lost Cities';
const ID = 'lost-cities';

/** A GraphQL answer, as the page's fetch reads it. */
const answer = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ data }),
});

/** Room left above a target, and below it (the phone's bar along the bottom), for the pointer and the page to read. */
const TOP = 60;
const BOTTOM = 120;

/**
 * Scrolls like a person, the wheel turned over the middle of the screen, until
 * `target` sits near the middle, when it isn't already well inside the window
 * (the recording is of the window, so a pointer sent below it is out of shot).
 * A target that stays put as the page scrolls (the phone's bar along the
 * bottom, a sticky header) is in the window if it is anywhere in it, so it is
 * left alone. The dialog's own controls are fixed, so they never come here.
 */
async function scrollIntoShot(page: Page, gif: Gif, target: Locator) {
  await target.waitFor();
  const box = await target.boundingBox();
  const { width, height } = page.viewportSize()!;
  if (!box) return;
  if (box.y >= TOP && box.y + box.height <= height - BOTTOM) return;
  // As a string: this file is type-checked without the browser's types.
  const fixed = await target.evaluate<boolean, undefined>(`(el) => {
    for (let at = el; at; at = at.parentElement) {
      const { position } = getComputedStyle(at);
      if (position === 'fixed' || position === 'sticky') return true;
    }
    return false;
  }`);
  if (fixed && box.y >= 0 && box.y + box.height <= height) return;
  await gif.glide(page, { x: width / 2, y: height / 2 });
  await gif.scroll(page, Math.round(box.y + box.height / 2 - height / 2));
  await stopsMoving(page, target);
}

/**
 * Waits, a frame at a time, until `target` has stopped moving, with all of it
 * in the window. The pointer is aimed at where the target is when a move
 * starts, so a page still settling (a scroll, a footer re-flowing as the votes
 * arrive) would have the click land beside it. (A string, as above.)
 */
async function stopsMoving(page: Page, target: Locator) {
  const handle = await target.elementHandle();
  await page.waitForFunction(
    `(el) => {
      const { top, bottom } = el.getBoundingClientRect();
      const still = top === el.__shotTop;
      el.__shotTop = top;
      return still && top >= 0 && bottom <= window.innerHeight;
    }`,
    handle,
    { polling: 'raf' },
  );
}

/**
 * Taps `target` once it is in shot. The pointer glides to it at a person's
 * pace, the page is let stop moving again (a glide is half a second, in which
 * the page can still shift), and the tap is then aimed afresh and made at
 * once, with no glide of its own to shift under.
 */
async function clickInShot(page: Page, gif: Gif, target: Locator) {
  await scrollIntoShot(page, gif, target);
  await gif.glide(page, target);
  await stopsMoving(page, target);
  await gif.click(page, target, { ms: 0 });
}

export default {
  name: 'bought-game',
  path: '/?c=want&v=grid&q=lost%20cities',
  // The owner's session, and the games query, which answers by where the move has taken the game.
  setup: async (page) => {
    let place: 'wanted' | 'arriving' | 'owned' = 'wanted';
    await page.route(
      (url) => url.pathname === '/api/graphql',
      (route) => {
        const op = operation(route.request());
        switch (op?.name) {
          case 'Session':
            return route.fulfill(answer({ session: { admin: true } }));
          case 'PendingSuggestions':
            return route.fulfill(answer({ pendingSuggestions: [] }));
          case 'Games':
            return route.fulfill(
              answer(
                place === 'wanted'
                  ? GAMES_ANSWER
                  : movedAnswer(ID, {
                      status: place === 'arriving' ? 'ARRIVING' : 'OWNED',
                      group: 'strat',
                      arriving: 'December 2',
                    }),
              ),
            );
          case 'MoveGame':
            place = op.variables.to === 'OWNED' ? 'owned' : 'arriving';
            return route.fulfill(answer({ moveGame: { id: ID, status: op.variables.to } }));
          default:
            return route.fallback();
        }
      },
    );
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
