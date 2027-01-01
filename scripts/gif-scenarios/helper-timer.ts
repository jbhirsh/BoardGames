// The Rule Helper's tools (#912). Pick a player opens under its step. A rule's timer starts and
// grows into the Timer tab. Then the calculator opens in Game end.
//
//   npm run pr-gif -- scripts/gif-scenarios/helper-timer.ts
//
// Fixture Quest has no timer of its own, so the setup card is made to name one. "before" only holds.
import { SCOREBOARD, SCORING, SETUP, QUEST, withCards } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import type { Scenario } from '../gif-types.ts';
import { must } from '../../shared/must.ts';

const TIMED = {
  ...SETUP,
  turnSeconds: 60,
  lines: [{ ...must(SETUP.lines[0]), text: ['Set out the board, then start the 60-second timer.'] }],
};
const ANSWER = withCards(['setup', TIMED], ['scoring', SCORING], ['calculator', SCOREBOARD]);

export default {
  name: 'helper-timer',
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
    // main has no timer in a rule.
    if (gif.side === 'before') return gif.hold(2000);
    const helper = page.getByRole('region', { name: 'Rule Helper' });
    await gif.hold(1200);
    await gif.click(page, helper.getByRole('button', { name: 'Setup', exact: true }));
    await gif.hold(1000);
    const pick = helper.getByRole('button', { name: 'Pick a player' });
    await gif.click(page, pick);
    await gif.click(page, helper.getByRole('button', { name: 'Spin' }));
    await gif.hold(3500);
    await gif.click(page, pick);
    await gif.click(page, helper.getByRole('button', { name: '60-second timer' }));
    await gif.hold(1000);
    await gif.click(page, helper.getByRole('button', { name: 'Start', exact: true }));
    await gif.hold(2000);
    await gif.click(page, helper.getByRole('button', { name: 'Open the Timer tab' }));
    await gif.hold(2000);
    await gif.click(page, helper.getByRole('button', { name: 'Game end', exact: true }));
    await gif.hold(1000);
    await gif.click(page, helper.getByRole('button', { name: 'Calculator', exact: true }));
    await gif.hold(2500);
  },
} satisfies Scenario;
