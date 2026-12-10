// The redesigned collection (#481), on a phone: the list, the grid it switches
// to, a swipe across a card's picture, then a tap on the card opening its
// pop-up, which turns a page of the game and closes again.
//
//   npm run pr-gif -- scripts/gif-scenarios/redesign-browse.ts
//
// It needs this change's cards, so main's recording ("before") may fail and PR GIFs leaves it out.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'redesign-browse',
  path: '/',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Show as cards' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('button', { name: 'Show as cards' }));
    const card = page.locator('.game-card').first();
    await card.waitFor();
    await page.waitForTimeout(1500);
    // A swipe across the picture turns to the next page of the game, where it has one.
    const art = (await card.locator('.card-corner-img').boundingBox())!;
    await gif.drag(
      page,
      { x: art.x + art.width * 0.8, y: art.y + art.height / 2 },
      { x: art.x + art.width * 0.1, y: art.y + art.height / 2 },
    );
    await page.waitForTimeout(1200);
    // A tap on the card's text opens its pop-up.
    await gif.click(page, card.locator('p').first());
    const popup = page.getByRole('dialog');
    await popup.waitFor();
    await page.waitForTimeout(1800);
    await gif.click(page, popup.getByRole('button', { name: /^Close/ }));
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('button', { name: 'Show as rows' }));
    await page.waitForTimeout(1800);
  },
} satisfies Scenario;
