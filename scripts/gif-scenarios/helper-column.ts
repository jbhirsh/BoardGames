// The Rule Helper beside the rulebook on a desktop (#886).
// It grows out of its button, shows Ask AI and closes back.
//
//   npm run pr-gif -- scripts/gif-scenarios/helper-column.ts
//
// Uses e2e stubs. main has no column, so "before" only holds the page.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'helper-column',
  path: '/rules/catan?p=4',
  viewport: { width: 1470, height: 956 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Search the rulebook' }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    if (gif.side === 'before') return;
    await gif.click(page, page.getByRole('button', { name: 'Rule Helper', exact: true }));
    await gif.hold(1800);
    const tabs = page.getByRole('group', { name: 'Rule Helper' });
    await gif.click(page, tabs.getByRole('button', { name: 'Ask AI', exact: true }));
    await gif.hold(1800);
    await gif.click(page, page.getByRole('button', { name: 'Close Rule Helper' }));
    await gif.hold(1500);
  },
} satisfies Scenario;
