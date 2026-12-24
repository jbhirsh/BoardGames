// Who goes first (#422) for Poetry for Neanderthals: spin the wheel, then
// "Start the timer".
//
//   npm run pr-gif -- scripts/gif-scenarios/first-player.ts
//
// main lacks this page, so "before" is left out.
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
