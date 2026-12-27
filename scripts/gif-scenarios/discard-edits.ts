// The edit sheet asks before dropping typed work (#775). Cancel keeps it; Discard closes it.
//
//   npm run pr-gif -- scripts/gif-scenarios/discard-edits.ts
//
// Owner-signed-in with e2e stubs, nothing paid. main closes the sheet at once.
import { movedAnswer } from '../../e2e/games.ts';
import { IDLE_SHEET, asOwner } from '../gif-shots.ts';
import { editButtonReady, openEditSheet } from '../gif-steps.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Lost Cities';

export default {
  name: 'discard-edits',
  path: '/?v=grid&q=lost%20cities',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await asOwner(page, {
      Games: () => movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }),
      ...IDLE_SHEET,
    });
  },
  ready: editButtonReady(GAME),
  play: async (page, gif) => {
    const sheet = await openEditSheet(page, gif, GAME, 800);
    await sheet.getByRole('textbox', { name: 'Name' }).fill('Lost Cities: Rivals');
    await gif.hold(1200);
    await gif.click(page, sheet.getByRole('button', { name: 'Close Edit game' }));
    // main has no prompt: its sheet is already gone.
    if (gif.side === 'before') return gif.hold(2000);
    const ask = page.getByRole('alertdialog', { name: 'Discard your edits?' });
    await ask.waitFor();
    await gif.hold(1500);
    await gif.click(page, ask.getByRole('button', { name: 'Cancel' }));
    await ask.waitFor({ state: 'hidden' });
    await gif.hold(1200);
    await gif.click(page, sheet.getByRole('button', { name: 'Close Edit game' }));
    await ask.waitFor();
    await gif.hold(1000);
    await gif.click(page, ask.getByRole('button', { name: 'Discard edits' }));
    await sheet.waitFor({ state: 'hidden' });
    await gif.hold(1500);
  },
} satisfies Scenario;
