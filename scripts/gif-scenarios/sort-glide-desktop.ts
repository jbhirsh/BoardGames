// The sorting glide (#859) on a computer: two sorts, then rows to cards. Arriving rows slide in.
//
//   npm run pr-gif -- scripts/gif-scenarios/sort-glide-desktop.ts
//
// main changes the list at once, so "before" takes the same clicks.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'sort-glide-desktop',
  path: '/',
  viewport: { width: 1470, height: 956 },
  width: 735,
  ready: async (page) => {
    await page.getByRole('button', { name: /^Sort/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    for (const name of [/Quickest/, /^[^A]*A[^Z]*Z/]) {
      await gif.click(page, page.getByRole('button', { name: /^Sort/ }));
      await gif.click(page, page.getByRole('radio', { name }));
      await gif.hold(1500);
    }
    await gif.click(page, page.getByRole('button', { name: 'Grid view' }));
    await gif.hold(1500);
  },
} satisfies Scenario;
