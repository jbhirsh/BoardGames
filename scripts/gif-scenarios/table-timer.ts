// The table timer (#422): Start on a 5-second turn, the dial draining, then
// the full-screen red "Time's up" with Next team on it, and the next
// team's turn ready to start.
//
//   npm run pr-gif -- scripts/gif-scenarios/table-timer.ts
//
// The turn is set to 5 seconds before the page opens (what the settings
// would save), so the recording is short. It needs this change's page, so
// main's recording ("before") fails and PR GIFs leaves it out.
import { clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'table-timer',
  path: '/timer/poetry-for-neanderthals',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await page.addInitScript(() => {
      localStorage.setItem('timer:poetry-for-neanderthals', JSON.stringify({ status: 'idle', length: 5 }));
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: 'Start' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start' }));
    // The dial drains, then the screen flashes red with its own buttons.
    const up = page.getByRole('alertdialog', { name: "Time's up" });
    await up.waitFor();
    await page.waitForTimeout(2500);
    await clickInShot(page, gif, up.getByRole('button', { name: 'Next team' }));
    await page.getByRole('button', { name: /Team 2's turn/ }).waitFor();
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
