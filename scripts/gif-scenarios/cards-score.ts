// Approved cards only (#517): the Rule Helper's calculator, its full page, two-name setup, then two rounds until Ana wins.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-score.ts
//
// Fixture Quest has no code card or pad, so pages draw approved cards. "before" is left out.
import { SCOREBOARD, SCORING, SETUP, QUEST, withCards } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import type { Scenario } from '../gif-types.ts';
import { must } from '../../shared/must.ts';

const ANSWER = withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', SCOREBOARD]);

export default {
  name: 'cards-score',
  path: `/rules/${QUEST}?p=2`,
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await answerGames(page, ANSWER);
  },
  ready: async (page) => {
    // The button on a wide screen or on main, the dock's handle on a phone.
    await page.getByRole('button', { name: /Rule Helper/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1500);
    // The calculator heads the Rule Helper's Game end tab; its arrows open the full page.
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    // A phone's dock has no button: its tabs open it.
    if (await toggle.isVisible()) await gif.click(page, toggle);
    await gif.hold(1000);
    await gif.click(page, page.getByRole('region', { name: 'Rule Helper' }).getByText('Game end'));
    await gif.hold(1000);
    await gif.click(page, page.getByRole('link', { name: 'Open the full score page' }));
    const players = page.getByRole('region', { name: 'Players' });
    await players.waitFor();
    await gif.hold(1200);
    for (const [label, name] of [
      ['Player 1 name', 'Ana'],
      ['Player 2 name', 'Ben'],
    ]) {
      await gif.click(page, page.getByLabel(must(label)));
      // The field holds "Player 1": select it, so the name replaces it.
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(must(name), { delay: 200 });
    }
    await gif.click(page, page.getByRole('button', { name: 'Start' }));
    await page.getByRole('spinbutton', { name: 'Ana' }).waitFor();
    await gif.hold(1000);
    for (const [round, ana, ben] of [
      [1, '30', '20'],
      [2, '25', '0'],
    ] as const) {
      await gif.click(page, page.getByRole('spinbutton', { name: 'Ana' }));
      await page.keyboard.type(ana, { delay: 200 });
      await gif.click(page, page.getByRole('spinbutton', { name: 'Ben' }));
      await page.keyboard.type(ben, { delay: 200 });
      await gif.click(page, page.getByRole('button', { name: `Add round ${round}` }));
      // The total row shows the round in; the second one ends the game, which says who won below.
      await page.getByRole('rowheader', { name: 'Total' }).waitFor();
      await gif.hold(1000);
    }
    await page.getByText('Ana wins.').waitFor();
    await gif.hold(2200);
  },
} satisfies Scenario;
