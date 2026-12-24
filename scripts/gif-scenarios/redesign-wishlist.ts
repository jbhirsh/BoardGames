// The wishlist (#481): the collection's card plus a vote heart, and its pop-up.
//
//   npm run pr-gif -- scripts/gif-scenarios/redesign-wishlist.ts
import { showCardsView } from '../gif-steps.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'redesign-wishlist',
  path: '/?c=want',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Show as cards' }).waitFor();
  },
  play: async (page, gif) => {
    const card = await showCardsView(page, gif, '.wish-card');
    await gif.click(page, card.locator('p').first());
    const popup = page.getByRole('dialog');
    await popup.waitFor();
    await page.waitForTimeout(2000);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
  },
} satisfies Scenario;
