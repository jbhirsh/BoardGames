// A game night poll (#291): the owner's Poll pill opens a sheet, Create poll takes them to the poll's page, and
// a friend ticks a game, giving a first name, then ticks a second.
//
//   npm run pr-gif -- scripts/gif-scenarios/polls.ts
//
// The page is signed in as the owner, and the API's answers are stubs (the poll's own, below): the poll holds
// the friend's ticks as they are made. It needs this change's poll page, so main's recording ("before") fails
// and PR GIFs leaves it out.
import { GAMES_ANSWER } from '../../e2e/games.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const SLUGS = GAMES_ANSWER.games.collection.slice(0, 3).map((g) => g.id);
const ID = '0123456789abcdef';

export default {
  name: 'polls',
  path: '/?d=60&v=grid',
  setup: async (page) => {
    let mine: { name: string; picks: string[] } | null = null;
    const poll = () => ({
      id: ID,
      title: 'Game night',
      games: SLUGS,
      addedGames: [],
      closesAt: Date.UTC(2030, 0, 8, 12),
      ballots: [{ name: 'Sam', picks: [SLUGS[1]!] }],
      mine,
    });
    await asOwner(page, {
      CreatePoll: () => ({ createPoll: { id: ID } }),
      Poll: () => ({ poll: poll() }),
      SetBallot: ({ name, picks }) => {
        mine = { name: String(name), picks: picks as string[] };
        return { setBallot: poll() };
      },
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: 'Poll', exact: true }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Poll', exact: true }));
    const start = page.getByRole('dialog', { name: 'Start a poll' });
    await start.waitFor();
    await page.waitForTimeout(1500);
    await gif.click(page, start.getByRole('button', { name: 'Create poll' }));
    await page.getByRole('heading', { level: 1, name: 'Game night' }).waitFor();
    await page.waitForTimeout(1800);
    // A friend's first tick asks a first name; the second needs no question.
    const first = page.getByRole('button', { name: /^Vote for / }).first();
    await clickInShot(page, gif, first);
    const who = page.getByRole('dialog', { name: "Who's voting?" });
    await who.waitFor();
    await gif.click(page, who.getByLabel(/first name/));
    await page.keyboard.type('Jordan', { delay: 200 });
    await gif.click(page, who.getByRole('button', { name: 'Vote' }));
    await who.waitFor({ state: 'hidden' });
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, page.getByRole('button', { name: /^Vote for / }).nth(2));
    await page.waitForTimeout(1800);
  },
} satisfies Scenario;
