// Who goes first (#422), Poetry for Neanderthals' own page: the wheel spun,
// then, with the pick made, "Start the timer" tapped, which opens the
// game's timer, started.
//
//   npm run pr-gif -- scripts/gif-scenarios/first-player.ts
//
// It needs this change's page, so main's recording ("before") fails and PR
// GIFs leaves it out.
import { clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'first-player',
  path: '/first/poetry-for-neanderthals',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Spin' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Spin' }));
    await page.getByRole('status').filter({ hasText: 'goes first' }).waitFor();
    await page.waitForTimeout(2200);
    await clickInShot(page, gif, page.getByRole('link', { name: 'Start the timer' }));
    await page.getByRole('button', { name: 'Start' }).waitFor();
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start' }));
    await page.waitForTimeout(2500);
  },
} satisfies Scenario;
