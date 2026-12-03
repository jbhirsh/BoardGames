// The table timer (#422), Poetry for Neanderthals' 1:30: started, run for a
// few seconds, then Next team, which hands the turn to the other team.
//
//   npm run pr-gif -- scripts/gif-scenarios/timer.ts
import { clickInShot } from '../gif-shots.ts';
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
    await page.waitForTimeout(1000);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start' }));
    await page.waitForTimeout(4000);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Pause' }));
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Next team' }));
    await page.waitForTimeout(1800);
  },
} satisfies Scenario;
