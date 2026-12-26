// The table timer (#422), Poetry for Neanderthals' 1:30: start, pause, then
// Next team from the turn order.
//
//   npm run pr-gif -- scripts/gif-scenarios/timer.ts
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'timer',
  path: '/timer/poetry-for-neanderthals',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Start' }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1000);
    await gif.clickInShot(page, page.getByRole('button', { name: 'Start' }));
    await gif.hold(4000);
    await gif.clickInShot(page, page.getByRole('button', { name: 'Pause' }));
    await gif.hold(1200);
    // A paused turn passes on from the turn order, which the team's name opens.
    await gif.clickInShot(page, page.getByRole('button', { name: /turn\. Show the turn order/ }));
    await gif.hold(1500);
    const order = page.getByRole('dialog', { name: 'Turn order' });
    await gif.clickInShot(page, order.getByRole('button', { name: 'Next team' }));
    await order.waitFor({ state: 'hidden' });
    await gif.hold(1800);
  },
} satisfies Scenario;
