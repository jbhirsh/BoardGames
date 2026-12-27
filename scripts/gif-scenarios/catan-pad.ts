// Catan's live pad: setup, building up a player, an award changing hands, Undo and the dice log.
//
//   npm run pr-gif -- scripts/gif-scenarios/catan-pad.ts
//
// Main has no Catan pad, so "before" shows its not-found page.
import type { Locator } from '@playwright/test';
import type { HoldingGif, Scenario } from '../gif-types.ts';

export default {
  name: 'catan-pad',
  path: '/score/catan',
  viewport: { width: 402, height: 874 },
  colorScheme: 'light',
  ready: async (page, gif) => {
    const heading = gif.side === 'before' ? 'No score calculator' : 'Who’s settling?';
    await page.getByRole('heading', { name: heading }).waitFor();
  },
  play: async (page, gif: HoldingGif) => {
    await gif.hold(1500);
    if (gif.side === 'before') return;
    // The tray and the tokens sit below the fold, so each tap scrolls its target into the shot.
    const tap = async (target: Locator) => {
      await gif.clickInShot(page, target);
      await gif.hold(900);
    };
    const button = (name: string | RegExp) => page.getByRole('button', { name });
    await tap(button('Start'));
    await tap(button('Add a city for Player 1'));
    await tap(button('Add a settlement for Player 1'));
    await tap(button(/^Longest Road/));
    await tap(page.getByRole('list', { name: 'Players' }).getByRole('button').nth(1));
    await tap(button(/^Longest Road/));
    await tap(button(/^Undo:/));
    await tap(page.getByRole('radio', { name: 'Dice log' }));
    for (const roll of [8, 7, 7]) await tap(page.getByRole('button', { name: `Rolled ${roll}`, exact: true }));
    await page.getByText('7 is on a streak: twice in a row').waitFor();
    await gif.hold(2000);
  },
} satisfies Scenario;
