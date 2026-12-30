// A sheet that refuses to close comes back (#775). The card review asks before dropping an edit.
// Cancel leaves the sheet on screen.
//
//   npm run pr-gif -- scripts/gif-scenarios/swipe-refused.ts
//
// Owner-signed-in with e2e stubs, nothing paid. main leaves the sheet off screen.
import type { Page } from '@playwright/test';
import { movedAnswer } from '../../e2e/games.ts';
import { SCOREBOARD, allParts } from '../../e2e/cards.ts';
import { IDLE_SHEET, asOwner } from '../gif-shots.ts';
import { editButtonReady, openEditSheet } from '../gif-steps.ts';
import type { Gif, Scenario } from '../gif-types.ts';
import { present } from '../../shared/must.ts';

const GAME = 'Lost Cities';

/** A finger dragging the sheet's grab bar down: the sheet listens for touches, which a mouse drag isn't. */
async function swipeDown(page: Page, gif: Gif, name: string) {
  const grab = page.getByRole('dialog', { name }).locator('[data-sheet-grab]').first();
  const box = present(await grab.boundingBox());
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await gif.glide(page, { x, y });
  const touch = (type: string, clientY: number) =>
    grab.evaluate(
      (el: EventTarget, t) => {
        const event = new Event(t.type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'touches', { value: [{ clientY: t.clientY }] });
        el.dispatchEvent(event);
      },
      { type, clientY },
    );
  await touch('touchstart', y);
  for (let step = 1; step <= 8; step += 1) {
    await touch('touchmove', y + step * 30);
    await gif.glide(page, { x, y: y + step * 30 }, 60);
  }
  await touch('touchend', y + 240);
}

export default {
  name: 'swipe-refused',
  path: '/?v=grid&q=lost%20cities',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await asOwner(page, {
      Games: () => movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }),
      ...IDLE_SHEET,
      GameCards: () => ({ gameCards: allParts(SCOREBOARD, 'draft') }),
    });
  },
  ready: editButtonReady(GAME),
  play: async (page, gif) => {
    await gif.hold(1200);
    const sheet = await openEditSheet(page, gif, GAME, 0);
    await gif.hold(800);
    await gif.click(page, sheet.getByRole('button', { name: /Review the cards for/ }));
    const name = `Review cards for ${GAME}`;
    const review = page.getByRole('dialog', { name });
    await gif.click(page, review.getByRole('button', { name: /^Scoring Rules/ }));
    await gif.click(page, review.getByRole('button', { name: 'Edit rules' }));
    await review.getByRole('textbox', { name: 'Rule 1' }).fill('Hold a continent: **4** points a turn');
    await gif.hold(1200);
    await swipeDown(page, gif, name);
    const ask = page.getByRole('dialog', { name: 'Discard your edits?' });
    await ask.waitFor();
    await gif.hold(1500);
    await gif.click(page, ask.getByRole('button', { name: 'Cancel' }));
    await ask.waitFor({ state: 'hidden' });
    await gif.hold(2000);
  },
} satisfies Scenario;
