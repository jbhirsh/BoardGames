// Who goes first (#422): hot potato, started and left to run out.
//
//   npm run pr-gif -- scripts/gif-scenarios/first-player-potato.ts
import { clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'first-player-potato',
  path: '/first/poetry-for-neanderthals',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Spin' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(800);
    await clickInShot(page, gif, page.getByRole('button', { name: /Way to pick/ }));
    await page.waitForTimeout(800);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Hot potato' }));
    await page.waitForTimeout(1000);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start' }));
    await page.getByText('Boom!').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(2500);
  },
} satisfies Scenario;
