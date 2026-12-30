// The Rule Helper's return arrow: a page ref jumps into the rulebook, and the arrow goes back.
//
//   npm run pr-gif -- scripts/gif-scenarios/return-arrow.ts
//
// Uses e2e stubs. main has no arrow, so "before" stays at the rulebook.
import { openRuleHelper } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'return-arrow',
  path: '/rules/catan?p=4',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async () => {},
  ready: async (page) => {
    await openRuleHelper(page);
  },
  play: async (page, gif) => {
    const ref = page.getByRole('link', { name: /p\.\d/ }).first();
    await gif.hold(1000);
    await gif.click(page, ref);
    await gif.hold(2500);
    if (gif.side === 'before') return;
    const back = page.getByRole('button', { name: 'Back to where you were in the Rule Helper' });
    await gif.click(page, back);
    await gif.hold(2500);
  },
} satisfies Scenario;
