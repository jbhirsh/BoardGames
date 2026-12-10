// The redesigned collection (#481) on a 13-inch desktop: the card grid with its pictures on the left, a card's
// pop-up, then the list.
//
//   npm run pr-gif -- scripts/gif-scenarios/redesign-browse-desktop.ts
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'redesign-browse-desktop',
  path: '/',
  viewport: { width: 1470, height: 956 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Grid view' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('button', { name: 'Grid view' }));
    const card = page.locator('.game-card').nth(1);
    await card.waitFor();
    await page.waitForTimeout(1500);
    await gif.click(page, card.locator('p').first());
    const popup = page.getByRole('dialog');
    await popup.waitFor();
    await page.waitForTimeout(1800);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);
    await gif.click(page, page.getByRole('button', { name: 'List view' }));
    await page.waitForTimeout(2000);
  },
} satisfies Scenario;
