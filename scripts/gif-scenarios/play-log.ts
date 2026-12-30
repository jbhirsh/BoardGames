// The owner's play log (#627): Log a play with game, players and winner; it
// tops the list.
//
//   npm run pr-gif -- scripts/gif-scenarios/play-log.ts
//
// Owner-signed-in (useAuth's flag) with stubs. main lacks the log page, so
// "before" is left out.
import { asOwner } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

/** A play as the log answers it. */
interface Logged {
  id: string;
  gameId: string;
  part: string;
  playedOn: string;
  createdAt: number;
  houseRules: string[];
  players: { name: string; score: number | null; won: boolean }[];
}

/** The day `ago` days before today, as the log keeps it. */
function daysAgo(ago: number): string {
  const day = new Date();
  day.setDate(day.getDate() - ago);
  return day.toLocaleDateString('en-CA');
}

/** The log the stubs keep: two plays of Catan and one of Azul, then what the scenario saves. */
function startingLog(): Logged[] {
  const P = (name: string, won = false) => ({ name, score: null, won });
  return [
    ['catan', 5, [P('Leo', true), P('Jess'), P('Sam')]],
    ['azul', 9, [P('Maya', true), P('Jess')]],
    ['catan', 30, [P('Sam', true), P('Leo')]],
  ].map(([gameId, ago, players], i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    gameId: gameId as string,
    part: '',
    playedOn: daysAgo(ago as number),
    createdAt: 10 - i,
    houseRules: [],
    players: players as Logged['players'],
  }));
}

export default {
  name: 'play-log',
  path: '/plays',
  viewport: { width: 402, height: 874 },
  setup: async (page) => {
    await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
    let plays = startingLog();
    await asOwner(page, {
      Plays: () => ({ plays }),
      LogPlay: (v) => {
        const play = v.play as Logged;
        plays = [{ ...play, houseRules: [], createdAt: 20 }, ...plays];
        return { logPlay: { id: play.id } };
      },
    });
  },
  ready: async (page) => {
    await page.getByRole('heading', { level: 1, name: 'Plays' }).waitFor();
  },
  play: async (page, gif) => {
    // Held for the viewer to read the log.
    await gif.hold(1500);
    await gif.clickInShot(page, page.getByRole('button', { name: 'Log a play' }));
    await page.getByRole('searchbox', { name: 'Search games' }).fill('Azul');
    await gif.clickInShot(page, page.getByRole('button', { name: 'Azul', exact: true }));
    await gif.clickInShot(page, page.getByRole('button', { name: /^Who played/ }));
    const players = page.getByRole('dialog', { name: 'Who played' });
    await players.getByRole('textbox').first().fill('Jess');
    await players.getByRole('textbox').last().fill('Priya');
    await gif.clickInShot(page, page.getByRole('checkbox', { name: 'Priya' }));
    await gif.clickInShot(page, players.getByRole('button', { name: 'Done' }));
    await gif.clickInShot(page, page.getByRole('button', { name: 'Save' }));
    await page.getByText('Today').waitFor();
    await gif.hold(3000);
  },
} satisfies Scenario;
