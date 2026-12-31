// The Rule Helper's dock on a phone (#886).
// A tab opens it, another shows Ask AI, and a page number drops it.
//
//   npm run pr-gif -- scripts/gif-scenarios/helper-dock.ts
//
// Uses e2e stubs. main has no dock, so "before" only holds the page.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'helper-dock',
  path: '/rules/catan?p=4',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Search the rulebook' }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    if (gif.side === 'before') return;
    const tabs = page.getByRole('group', { name: 'Rule Helper' });
    await gif.click(page, tabs.getByRole('button', { name: 'Setup', exact: true }));
    await gif.hold(1800);
    await gif.click(page, tabs.getByRole('button', { name: 'Ask AI', exact: true }));
    await gif.hold(1500);
    await gif.click(page, tabs.getByRole('button', { name: 'Setup', exact: true }));
    await gif.hold(800);
    await gif.click(page, page.getByRole('link', { name: 'Base game, p.4' }).first());
    await gif.hold(2500);
  },
} satisfies Scenario;
