// The redesigned collection (#481) on a phone: list, grid, picture swipe, pop-up page turn.
//
//   npm run pr-gif -- scripts/gif-scenarios/redesign-browse.ts
//
// It needs this change's cards, so "before" may fail and be left out.
import { showCardsView } from '../gif-steps.ts';
import type { Scenario } from '../gif-types.ts';
import { present } from '../../shared/must.ts';

export default {
  name: 'redesign-browse',
  path: '/',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Show as cards' }).waitFor();
  },
  play: async (page, gif) => {
    const card = await showCardsView(page, gif, '.game-card');
    // A swipe across the picture turns to the next page of the game, where it has one.
    const art = present(await card.locator('.card-corner-img').boundingBox());
    await gif.swipe(
      page,
      { x: art.x + art.width * 0.8, y: art.y + art.height / 2 },
      { x: art.x + art.width * 0.1, y: art.y + art.height / 2 },
    );
    await gif.hold(1200);
    // A tap on the card's text opens its pop-up.
    await gif.click(page, card.locator('p').first());
    const popup = page.getByRole('dialog');
    await popup.waitFor();
    await gif.hold(1800);
    await gif.click(page, popup.getByRole('button', { name: /^Close/ }));
    await gif.hold(1200);
    await gif.click(page, page.getByRole('button', { name: 'Show as rows' }));
    await gif.hold(1800);
  },
} satisfies Scenario;
