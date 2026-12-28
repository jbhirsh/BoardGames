// Azul's pad: the tiles a player placed tapped on their own wall, which score themselves.
//
//   npm run pr-gif -- scripts/gif-scenarios/azul-rounds.ts
//
// Main asks for the score track's end and the bonuses, so "before" shows that sheet.
import type { Locator } from '@playwright/test';
import { startButtonReady } from '../gif-steps.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'azul-rounds',
  path: '/score/azul',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: startButtonReady,
  play: async (page, gif) => {
    await gif.hold(1000);
    const tap = async (target: Locator, ms = 700) => {
      await gif.clickInShot(page, target);
      await gif.hold(ms);
    };
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    const space = (row: number, column: number) => page.getByRole('button', { name: `, row ${row}, column ${column}` });
    await tap(button('Start'), 1500);
    if (gif.side === 'before') return;
    await tap(space(1, 2));
    await tap(space(2, 2));
    await tap(button('Next'));
    await tap(space(1, 4));
    await tap(button('Floor space 1, minus 1'));
    await tap(button('Done'), 1200);
    await tap(button('Score round 2'));
    // It joins two tiles, across and down.
    await tap(space(1, 3));
    await tap(space(3, 2), 1200);
    await tap(button('Next'));
    await tap(button('Done'), 1200);
    await tap(button(/^Player 1/));
    await gif.hold(2000);
  },
} satisfies Scenario;
