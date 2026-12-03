// The phone's Filters sheet (#450, keywords in groups): opened, Sort and Time
// picked from their menus, a player count typed into the Players box, a
// keyword tile chosen, then Show games.
//
//   npm run pr-gif -- scripts/gif-scenarios/filters-sheet.ts
//
// On main the sheet is a list of option chips, so the before side shows the old
// sheet taking the same taps where it can.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'filters-sheet',
  path: '/',
  viewport: { width: 402, height: 874 },
  ready: async (page) => {
    await page.getByRole('button', { name: /^Filters/ }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('button', { name: /^Filters/ }));
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await sheet.waitFor();
    await page.waitForTimeout(1000);
    await gif.click(page, sheet.getByRole('button', { name: /^Sort/ }));
    await gif.click(page, sheet.getByRole('radio', { name: 'Quickest First' }));
    await gif.click(page, sheet.getByRole('button', { name: /^Time/ }));
    await gif.click(page, sheet.getByRole('radio', { name: 'Up to 30 min' }));
    await gif.click(page, sheet.getByRole('textbox', { name: 'Number of players' }));
    await page.keyboard.type('4', { delay: 350 });
    await gif.click(page, sheet.getByRole('button', { name: 'Strategy' }));
    await page.waitForTimeout(1200);
    await gif.click(page, sheet.getByRole('button', { name: /^Show \d+ games?$/ }));
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
