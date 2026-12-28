// What the play log adds up to: its stats, most played and who wins. Then the
// dusty shelf, where a tap blows the dust off a game.
//
//   npm run pr-gif -- scripts/gif-scenarios/play-stats.ts
//
// Owner-signed-in, stubbed. main's log has no way to either page, so "before"
// is left out.
import { asReturningOwner, loggedPlay } from '../gif-plays.ts';
import type { Scenario } from '../gif-types.ts';

/** Enough plays, over long enough, to open every view: game, days ago, who played, who won. */
const ROWS: [string, number, string[], string[]][] = [
  ['azul', 0, ['Dana', 'Priya', 'Leo'], ['Priya']],
  ['pandemic', 1, ['Dana', 'Priya'], ['Dana', 'Priya']],
  ['azul', 3, ['Dana', 'Priya'], ['Priya']],
  ['azul', 5, ['Dana', 'Priya', 'Leo'], ['Leo']],
  ['pandemic', 8, ['Dana', 'Priya', 'Leo'], []],
  ['azul', 9, ['Dana', 'Priya'], ['Dana']],
  ['azul', 11, ['Dana', 'Priya'], ['Priya']],
  ['catan', 40, ['Dana', 'Priya', 'Leo'], ['Dana']],
  ['catan', 70, ['Dana', 'Priya', 'Leo'], ['Dana']],
  ['risk', 420, ['Dana', 'Priya', 'Leo'], ['Priya']],
];

export default {
  name: 'play-stats',
  path: '/plays',
  viewport: { width: 402, height: 874 },
  setup: async (page) => {
    const plays = ROWS.map(([gameId, ago, players, won], at) => loggedPlay(at, gameId, ago, players, won));
    await asReturningOwner(page, { Plays: () => ({ plays }) });
  },
  ready: async (page) => {
    await page.getByRole('link', { name: 'Play stats' }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    await gif.clickInShot(page, page.getByRole('link', { name: 'Play stats' }));
    await page.getByRole('heading', { level: 1, name: 'Play stats' }).waitFor();
    await gif.hold(2000);
    const most = page.getByRole('region', { name: 'Most played' });
    await gif.clickInShot(page, most.getByRole('button', { name: '2 plays of Catan' }));
    await gif.hold(1800);
    const wins = page.getByRole('region', { name: 'Who wins' });
    await gif.clickInShot(page, wins.getByRole('button', { name: /Dana/ }));
    await gif.hold(1800);
    await gif.clickInShot(page, page.getByRole('link', { name: 'See the dusty shelf' }));
    await page.getByRole('heading', { level: 1, name: 'The dusty shelf' }).waitFor();
    await gif.hold(2000);
    await gif.clickInShot(page, page.getByRole('button', { name: /\. Never logged\.$/ }).first());
    await gif.hold(2000);
    await gif.clickInShot(page, page.getByRole('button', { name: 'Play it tonight' }));
    await gif.hold(2500);
  },
} satisfies Scenario;
