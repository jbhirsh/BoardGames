// The wishlist (#481): the same card as the collection's, a vote heart on it, and a tap on the card opening its
// pop-up.
//
//   npm run pr-gif -- scripts/gif-scenarios/redesign-wishlist.ts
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
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('button', { name: 'Show as cards' }));
    const card = page.locator('.wish-card').first();
    await card.waitFor();
    await page.waitForTimeout(1500);
    await gif.click(page, card.locator('p').first());
    const popup = page.getByRole('dialog');
    await popup.waitFor();
    await page.waitForTimeout(2000);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
  },
} satisfies Scenario;
