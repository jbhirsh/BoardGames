// A tap on the Filters sheet's title closes its open Sort menu, as on an iPhone.
//
//   npm run pr-gif -- scripts/gif-scenarios/filters-menu-close.ts
//
// iOS Safari sends no mouse events for that tap, and never focuses a tapped button. The recording's WebKit does both,
// so the events are stopped and the focus is dropped here. Without that, before and after look the same.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'filters-menu-close',
  path: '/',
  viewport: { width: 402, height: 874 },
  setup: async (page) => {
    await page.addInitScript({
      content: "window.addEventListener('mousedown', (e) => e.stopImmediatePropagation(), true);",
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: /^Filters/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1000);
    await gif.click(page, page.getByRole('button', { name: /^Filters/ }));
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await sheet.waitFor();
    await gif.hold(800);
    const sort = sheet.getByRole('button', { name: /^Sort/ });
    await gif.click(page, sort);
    await sort.blur();
    await gif.hold(1200);
    await gif.click(page, sheet.getByRole('heading', { name: 'Filters' }));
    await gif.hold(2000);
  },
} satisfies Scenario;
