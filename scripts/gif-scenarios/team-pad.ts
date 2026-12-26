// The team pad (#423): Taboo setup, a timed turn, then End turn.
//
//   npm run pr-gif -- scripts/gif-scenarios/team-pad.ts
//
// main lacks this page, so "before" is left out.
import { startButtonReady } from '../gif-steps.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'team-pad',
  path: '/score/taboo',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: startButtonReady,
  play: async (page, gif) => {
    await gif.clickInShot(page, page.getByRole('button', { name: 'Start', exact: true }));
    await gif.clickInShot(page, page.getByRole('button', { name: 'Start the timer' }));
    for (let i = 0; i < 3; i++) await gif.clickInShot(page, page.getByRole('button', { name: 'More Guessed' }));
    await gif.clickInShot(page, page.getByRole('button', { name: 'More Squeaked or skipped' }));
    await gif.clickInShot(page, page.getByRole('button', { name: /^End turn/ }));
    await page.getByRole('heading', { name: 'Team 2', exact: true }).waitFor();
  },
} satisfies Scenario;
