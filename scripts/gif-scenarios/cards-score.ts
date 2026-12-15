// A game with approved cards only (#517): its rules page, the Score link, the scoreboard's setup (two names, Start),
// a round of scores, then a second that takes Ana past the target, and Ana wins.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-score.ts
//
// The API's answers are the e2e stubs' (e2e/cards.ts): Fixture Quest has no code card and no score pad, so the
// pages draw its setup, Scoring Rules and scoreboard from its approved cards. It needs this change's pages, so
// main's recording ("before") fails and PR GIFs leaves it out.
import { SCOREBOARD, SCORING, SETUP, QUEST, withCards } from '../../e2e/cards.ts';
import { operation } from '../gif-setup.ts';
import type { Scenario } from '../gif-types.ts';

const ANSWER = withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', SCOREBOARD]);

export default {
  name: 'cards-score',
  path: `/rules/${QUEST}?p=3`,
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await page.route(
      (url) => url.pathname === '/api/graphql',
      (route) =>
        operation(route.request())?.name === 'Games'
          ? route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ data: ANSWER }),
            })
          : route.fallback(),
    );
  },
  ready: async (page) => {
    await page.getByRole('link', { name: 'Score', exact: true }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1500);
    await gif.click(page, page.getByRole('link', { name: 'Score', exact: true }));
    const players = page.getByRole('region', { name: 'Players' });
    await players.waitFor();
    await page.waitForTimeout(1200);
    for (const [label, name] of [
      ['Player 1 name', 'Ana'],
      ['Player 2 name', 'Ben'],
    ]) {
      await gif.click(page, page.getByLabel(label!));
      // The field holds "Player 1": select it, so the name replaces it.
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(name!, { delay: 200 });
    }
    await gif.click(page, page.getByRole('button', { name: 'Start' }));
    await page.getByRole('spinbutton', { name: 'Ana' }).waitFor();
    await page.waitForTimeout(1000);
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
      await page.waitForTimeout(1000);
    }
    await page.getByText('Ana wins.').waitFor();
    await page.waitForTimeout(2200);
  },
} satisfies Scenario;
