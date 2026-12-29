// The sorting glide (#859) on a phone: a sort from the Filters sheet, a search typed, rows to cards.
//
//   npm run pr-gif -- scripts/gif-scenarios/sort-glide.ts
//
// main changes the list at once, so "before" takes the same taps.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'sort-glide',
  path: '/',
  viewport: { width: 402, height: 874 },
  ready: async (page) => {
    await page.getByRole('button', { name: /^Filters/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    await gif.click(page, page.getByRole('button', { name: /^Filters/ }));
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await gif.click(page, sheet.getByRole('button', { name: /^Sort/ }));
    await gif.click(page, sheet.getByRole('radio', { name: 'Quickest First' }));
    await gif.click(page, sheet.getByRole('button', { name: /^Show \d+ games?$/ }));
    await gif.hold(1500);
    await gif.click(page, page.getByPlaceholder('Search games...'));
    await page.keyboard.type('ca', { delay: 500 });
    await gif.hold(1500);
    await gif.click(page, page.getByRole('button', { name: 'Show as cards' }));
    await gif.hold(1500);
  },
} satisfies Scenario;
