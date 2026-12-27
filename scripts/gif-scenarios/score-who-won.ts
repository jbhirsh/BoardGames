// The party games' pad: a tap names a round's winner, and End game calls a game with no end score.
//
//   npm run pr-gif -- scripts/gif-scenarios/score-who-won.ts
//
// Main asks every player's score each round, so "before" shows that form.
import { GAMES_WHO_WON } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'score-who-won',
  path: '/score/cards-against-humanity',
  viewport: { width: 402, height: 874 },
  colorScheme: 'light',
  setup: async (page) => {
    await answerGames(page, GAMES_WHO_WON);
  },
  ready: async (page) => {
    await page.getByRole('button', { name: 'Start' }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1000);
    await gif.clickInShot(page, page.getByRole('button', { name: 'Start' }));
    await gif.hold(1500);
    if (gif.side === 'before') return;
    const won = page.getByRole('group', { name: 'Who won the black card?' });
    for (const [round, player] of [
      [1, 'Player 2'],
      [2, 'Player 2'],
    ] as const) {
      await gif.clickInShot(page, won.getByRole('button', { name: player }));
      await gif.hold(800);
      await gif.clickInShot(page, page.getByRole('button', { name: `Add round ${round}` }));
      await gif.hold(1000);
    }
    await gif.clickInShot(page, page.getByRole('button', { name: 'End game' }));
    await page.getByText('Player 2 wins.').waitFor();
    await gif.hold(2200);
  },
} satisfies Scenario;
