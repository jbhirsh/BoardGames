// The owner's play log (#627): the log page, then Log a play: the game
// picked, the players named, the winner ticked, and the play saved to the
// top of the list.
//
//   npm run pr-gif -- scripts/gif-scenarios/play-log.ts
//
// The page is signed in as the owner, in a browser that was hers (useAuth's
// flag), and the API's answers are stubs that keep what is saved. It needs
// this change's log page, so main's recording ("before") fails and PR GIFs
// leaves it out.
import { asOwner, clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

/** A play as the log answers it. */
interface Logged {
  id: string;
  gameId: string;
  part: string;
  playedOn: string;
  createdAt: number;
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
        plays = [{ ...play, createdAt: 20 }, ...plays];
        return { logPlay: { id: play.id } };
      },
    });
  },
  ready: async (page) => {
    await page.getByRole('heading', { level: 1, name: 'Plays' }).waitFor();
  },
  play: async (page, gif) => {
    // Held for the viewer to read the log.
    await page.waitForTimeout(1500);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Log a play' }));
    await page.getByRole('searchbox', { name: 'Search games' }).fill('Azul');
    await clickInShot(page, gif, page.getByRole('button', { name: 'Azul', exact: true }));
    await clickInShot(page, gif, page.getByRole('button', { name: /^Players/ }));
    const players = page.getByRole('dialog', { name: 'Players' });
    await players.getByRole('textbox').first().fill('Jess');
    await players.getByRole('textbox').last().fill('Priya');
    await clickInShot(page, gif, players.getByRole('button', { name: 'Done' }));
    await clickInShot(page, gif, page.getByRole('button', { name: /^Winner/ }));
    await clickInShot(page, gif, page.getByRole('checkbox', { name: 'Priya' }));
    await clickInShot(page, gif, page.getByRole('dialog', { name: 'Winner' }).getByRole('button', { name: 'Done' }));
    await clickInShot(page, gif, page.getByRole('button', { name: 'Save' }));
    await page.getByText('Today').waitFor();
    await page.waitForTimeout(3000);
  },
} satisfies Scenario;
