// Who goes first (#422): Fingers, the four players' fingers going down one
// at a time, then held still: the highlight ticks round them and lands on the
// pick. The touches are sent as pointer events, as a touch screen sends them.
//
//   npm run pr-gif -- scripts/gif-scenarios/first-player-fingers.ts
import { clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'first-player-fingers',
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
    await clickInShot(page, gif, page.getByRole('button', { name: 'Fingers' }));
    await page.waitForTimeout(1200);
    const pad = page.getByRole('group', { name: 'Touch area' });
    const touches = [
      { pointerId: 1, clientX: 110, clientY: 470 },
      { pointerId: 2, clientX: 290, clientY: 440 },
      { pointerId: 3, clientX: 130, clientY: 640 },
      { pointerId: 4, clientX: 280, clientY: 620 },
    ];
    for (const touch of touches) {
      await pad.dispatchEvent('pointerdown', touch);
      await page.waitForTimeout(1100);
    }
    await page.getByRole('status').filter({ hasText: 'goes first' }).waitFor({ timeout: 20_000 });
    await page.waitForTimeout(2800);
  },
} satisfies Scenario;
