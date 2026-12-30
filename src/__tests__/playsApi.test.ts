// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import { campaignStarts, games, playPlayers, plays, rulebooks, subGames } from '../../api/_db/schema';
import { ApiError } from '../../api/_resolvers/errors';
import { deletePlay, editPlay, logPlay, type PlaysDeps } from '../../api/_resolvers/plays';
import { removeGame } from '../../api/_resolvers/removal';
import { beforeBatch } from './helpers/meanwhile';
import { OWNER_COOKIE, testApi, type GqlError, type TestApi } from './helpers/api';
import { curated, seed } from './helpers/rows';

// The play log (#627) through the API: owner-only JSON, once per id, rules,
// and Remove.

const PLAY = `fragment P on Play { id gameId part playedOn createdAt chapter houseRules players { name score won } }`;
const LIST = `query($gameId: String) { plays(gameId: $gameId) { ...P } } ${PLAY}`;
const LOG = `mutation($play: PlayInput!) { logPlay(play: $play) { ...P } } ${PLAY}`;
const EDIT = `mutation($play: PlayEdit!) { editPlay(play: $play) { ...P } } ${PLAY}`;
const DELETE = `mutation($id: String!) { deletePlay(id: $id) }`;

const NOW = Date.UTC(2026, 11, 20, 12);
const ID = '0b7f4c1e-6a1d-4c3a-9a55-1f2e3d4c5b6a';
const ID_2 = '1c8e5d2f-7b2e-4d4b-8b66-2a3f4e5d6c7b';

const players = [
  { name: 'Jess', score: 61, won: true },
  { name: 'Sam', score: 48, won: false },
];
const play = (over: Record<string, unknown> = {}) => ({
  id: ID,
  gameId: 'azul',
  playedOn: '2026-12-19',
  players,
  ...over,
});

let api: TestApi;
afterEach(() => api.close());

/** Shelf: Azul and a deck with Hearts; wishlist: SETI; Coming Soon: Wingspan. */
async function shelf() {
  api = testApi((base) => ({ suggestions: { ...base.suggestions, now: () => NOW } }));
  const db = await api.db();
  await seed(db, {
    gameRows: [
      curated({ id: 'azul', name: 'Azul', status: 'owned', bggId: 230802 }),
      curated({ id: 'card-deck', name: 'Card Deck', status: 'owned', bggId: null }),
      curated(),
      curated({ id: 'wingspan', name: 'Wingspan', status: 'arriving', bggId: 266192 }),
    ],
  });
  await db.insert(subGames).values({
    gameId: 'card-deck',
    slug: 'hearts',
    position: 0,
    kind: 'card-game',
    name: 'Hearts',
    players: '4',
    minPlayers: 4,
    maxPlayers: 4,
    dur: '30 min',
    minutes: 30,
    short: 'Avoid the hearts.',
    video: 'how to play Hearts',
  });
}

/** The API's database, its next batch running `before` first, as another tab acting between a read and a write. */
async function racing(before: (db: LibSQLDatabase) => Promise<unknown>): Promise<PlaysDeps> {
  const db = await api.db();
  // The second batch is the write: the race lands after the checks have passed.
  const proxy = beforeBatch(db, 2, () => before(db));
  return { db: () => Promise.resolve(proxy), now: () => NOW };
}

/** The refusal `run` ends in. */
async function refusal(run: Promise<unknown>): Promise<ApiError> {
  try {
    await run;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error('expected a refusal');
}

const owner = (query: string, variables?: Record<string, unknown>) =>
  api.run(query, variables, { cookie: OWNER_COOKIE });
const codeOf = (res: { errors: GqlError[] }) => res.errors[0]?.extensions?.code;

describe('logPlay', () => {
  it('saves a play and answers it, its players in order', async () => {
    await shelf();
    const res = await owner(LOG, { play: play() });
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({
      logPlay: {
        id: ID,
        gameId: 'azul',
        part: '',
        playedOn: '2026-12-19',
        createdAt: NOW,
        chapter: '',
        houseRules: [],
        players,
      },
    });
  });

  const lost = players.map((p) => ({ ...p, won: false }));
  const coop = async () => {
    await shelf();
    await (
      await api.db()
    )
      .insert(games)
      .values(curated({ id: 'pandemic', name: 'Pandemic', status: 'owned', bggId: 30549, collectionGroup: 'coop' }));
  };

  it.each([
    ['a campaign game that is no slug', { chapter: 'Game 4' }, 'A campaign game is empty or a slug'],
    ['a slug with a tail', { chapter: 'game-4!' }, 'A campaign game is empty or a slug'],
    ['a slug with a head', { chapter: '!game-4' }, 'A campaign game is empty or a slug'],
    ['a house rule with no name', { houseRules: [''] }, 'A house rule has a name'],
  ])('refuses %s, saving nothing', async (_, over, message) => {
    await coop();
    const res = await owner(LOG, { play: play({ gameId: 'pandemic', ...over }) });
    expect(res.errors[0]).toMatchObject({ message, extensions: { code: 'INVALID_PLAY' } });
    expect(await (await api.db()).select().from(plays)).toEqual([]);
  });

  it('gives a play stored without house rules an empty list', async () => {
    await shelf();
    await (await api.db()).insert(plays).values({ id: ID, gameId: 'azul', playedOn: '2026-12-19', createdAt: 1 });
    expect((await owner(LIST)).data).toMatchObject({ plays: [{ chapter: '', houseRules: [] }] });
  });

  it('saves a co-op loss, with its campaign game and house rules', async () => {
    await coop();
    const res = await owner(LOG, {
      play: play({ gameId: 'pandemic', players: lost, chapter: 'game-4', houseRules: ['Split by cost'] }),
    });
    expect(res.errors).toEqual([]);
    expect(res.data).toMatchObject({ logPlay: { chapter: 'game-4', houseRules: ['Split by cost'], players: lost } });
  });

  it('keeps the campaign game and house rules through an edit that leaves them out', async () => {
    await coop();
    await owner(LOG, { play: play({ gameId: 'pandemic', chapter: 'game-4', houseRules: ['Split by cost'] }) });
    const res = await owner(EDIT, { play: { id: ID, playedOn: '2026-12-18', players: lost } });
    expect(res.errors).toEqual([]);
    expect(res.data).toMatchObject({
      editPlay: { playedOn: '2026-12-18', chapter: 'game-4', houseRules: ['Split by cost'], players: lost },
    });
  });

  it('saves a play sent twice once, answering the first even when the second differs', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    const again = await owner(LOG, { play: play({ playedOn: '2026-12-18', players: [{ name: 'Al', won: true }] }) });
    expect(again.data).toMatchObject({ logPlay: { playedOn: '2026-12-19', players } });
    const db = await api.db();
    expect(await db.select().from(plays)).toHaveLength(1);
    expect(await db.select().from(playPlayers)).toHaveLength(2);
  });

  it('saves a play without scores, trims names, and takes a game inside the box', async () => {
    await shelf();
    const res = await owner(LOG, {
      play: play({
        gameId: 'card-deck',
        part: 'hearts',
        players: [
          { name: ' Jess ', won: true },
          { name: 'Sam', won: false },
        ],
      }),
    });
    expect(res.data).toMatchObject({
      logPlay: {
        part: 'hearts',
        players: [
          { name: 'Jess', score: null, won: true },
          { name: 'Sam', score: null, won: false },
        ],
      },
    });
  });

  it.each([
    ['no players', { players: [] }, 'A play has at least one player'],
    ['no winner', { players: [{ name: 'Jess', won: false }] }, 'A play has at least one winner'],
    [
      'more than 20 players',
      { players: Array.from({ length: 21 }, (_, i) => ({ name: `P${i}`, won: i === 0 })) },
      'A play has at most 20 players',
    ],
    ['a blank name', { players: [{ name: '  ', won: true }] }, 'Each player has a name'],
    ['a name of 25', { players: [{ name: 'x'.repeat(25), won: true }] }, 'A name can be at most 24 characters'],
    ['a date that is no day', { playedOn: '2026-02-30' }, 'A date is a real day, written YYYY-MM-DD'],
    ['a date after tomorrow', { playedOn: '2026-12-22' }, 'A play can’t be dated after today'],
    ['an id that is no UUID', { id: 'play-1' }, "A play's id is a UUID"],
    ['a part the game hasn’t', { part: 'hearts' }, 'The game has no such part'],
    ['a score past a million', { players: [{ name: 'Jess', score: 1e7, won: true }] }, 'A score is at most 1,000,000'],
  ])('refuses %s, saving nothing', async (_, over, message) => {
    await shelf();
    const res = await owner(LOG, { play: play(over) });
    expect(res.errors[0]).toMatchObject({ message, extensions: { code: 'INVALID_PLAY' } });
    expect(await (await api.db()).select().from(plays)).toEqual([]);
  });

  it("takes tomorrow, as the phone's day can be ahead of the server's", async () => {
    await shelf();
    expect((await owner(LOG, { play: play({ playedOn: '2026-12-21' }) })).errors).toEqual([]);
  });

  it('refuses a game on the wishlist or Coming Soon, and one the site has not', async () => {
    await shelf();
    expect(codeOf(await owner(LOG, { play: play({ gameId: 'seti' }) }))).toBe('NOT_IN_COLLECTION');
    expect(codeOf(await owner(LOG, { play: play({ gameId: 'wingspan' }) }))).toBe('NOT_IN_COLLECTION');
    const gone = await owner(LOG, { play: play({ gameId: 'nothing' }) });
    expect([gone.status, codeOf(gone)]).toEqual([404, 'NO_GAME']);
  });
});

describe('logPlay and editPlay, meanwhile', () => {
  it('answers the first of two sends racing, its players unchanged', async () => {
    await shelf();
    const deps = await racing(async (db) => {
      await db.insert(plays).values({ id: ID, gameId: 'azul', playedOn: '2026-12-19', createdAt: 1 });
      await db.insert(playPlayers).values({ playId: ID, position: 0, name: 'Jess', score: 61, won: true });
    });
    const answer = await logPlay(deps, play());
    expect(answer.players).toEqual([{ name: 'Jess', score: 61, won: true }]);
    expect(await (await api.db()).select().from(playPlayers)).toHaveLength(1);
  });

  it('answers NO_GAME for a game removed as its play is sent', async () => {
    await shelf();
    const deps = await racing(() => removeGame(api.deps.suggestions, 'azul'));
    expect((await refusal(logPlay(deps, play()))).extensions.code).toBe('NO_GAME');
    expect(await (await api.db()).select().from(plays)).toEqual([]);
  });

  it('answers NO_PLAY for an edit of a play deleted as it is sent', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    const deps = await racing((db) => deletePlay({ db: () => Promise.resolve(db) }, ID));
    const edit = { id: ID, playedOn: '2026-12-18', players };
    expect((await refusal(editPlay(deps, edit))).extensions.code).toBe('NO_PLAY');
    expect(await (await api.db()).select().from(playPlayers)).toEqual([]);
  });
});

describe('the edges of a play', () => {
  it('takes 20 players, and a part sent as null as the game itself', async () => {
    await shelf();
    const twenty = Array.from({ length: 20 }, (_, i) => ({ name: `P${i}`, won: i === 0 }));
    const res = await owner(LOG, { play: play({ part: null, players: twenty }) });
    expect(res.errors).toEqual([]);
    expect(res.data).toMatchObject({ logPlay: { part: '' } });
  });

  it('dates a play no later than tomorrow, even at midnight by the server’s clock', async () => {
    await shelf();
    const midnight: PlaysDeps = { db: api.db, now: () => Date.UTC(2026, 11, 20) };
    await expect(logPlay(midnight, play({ playedOn: '2026-12-21' }))).resolves.toMatchObject({ id: ID });
    const late = await refusal(logPlay(midnight, play({ id: ID_2, playedOn: '2026-12-22' })));
    expect(late.message).toBe('A play can’t be dated after today');
    const early: PlaysDeps = { db: api.db, now: () => Date.UTC(2026, 0, 1) };
    const edit = await refusal(editPlay(early, { id: ID, playedOn: '2026-12-21', players }));
    expect(edit.extensions.code).toBe('INVALID_PLAY');
  });

  it('refuses a game Remove left as a row', async () => {
    await shelf();
    await (await api.db()).update(games).set({ status: 'removed' }).where(eq(games.id, 'azul'));
    expect(codeOf(await owner(LOG, { play: play() }))).toBe('NO_GAME');
  });

  it('answers a play saved before, even once its game is no longer one it would take', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    await (await api.db()).update(games).set({ status: 'wanted' }).where(eq(games.id, 'azul'));
    expect((await owner(LOG, { play: play() })).data).toMatchObject({ logPlay: { id: ID, players } });
  });

  it('lists a play with no players left as having none', async () => {
    await shelf();
    await (await api.db()).insert(plays).values({ id: ID, gameId: 'azul', playedOn: '2026-12-19', createdAt: 1 });
    expect((await owner(LIST)).data).toMatchObject({ plays: [{ id: ID, players: [] }] });
  });

  it('passes on a save or an edit failing for another reason', async () => {
    await shelf();
    const failing = await racing(() => {
      return Promise.reject(new Error('the database is away'));
    });
    await expect(logPlay(failing, play())).rejects.toThrow('the database is away');
    await owner(LOG, { play: play() });
    const failingAgain = await racing(() => {
      return Promise.reject(new Error('the database is away'));
    });
    await expect(editPlay(failingAgain, { id: ID, playedOn: '2026-12-18', players })).rejects.toThrow(
      'the database is away',
    );
  });
});

describe('a play’s part and names', () => {
  it('takes a rulebook tab as a part, and an edit moves a play to another or refuses one the game hasn’t', async () => {
    await shelf();
    await (
      await api.db()
    )
      .insert(rulebooks)
      .values({ key: 'card-deck.spades', gameId: 'card-deck', slug: 'spades', position: 0 });
    await owner(LOG, { play: play({ gameId: 'card-deck', part: 'spades' }) });
    const moved = await owner(EDIT, { play: { id: ID, part: 'hearts', playedOn: '2026-12-19', players } });
    expect(moved.data).toMatchObject({ editPlay: { part: 'hearts' } });
    const bad = await owner(EDIT, { play: { id: ID, part: 'bridge', playedOn: '2026-12-19', players } });
    expect(bad.errors[0]).toMatchObject({ message: 'The game has no such part', extensions: { code: 'INVALID_PLAY' } });
  });

  it('refuses a name with a control character', async () => {
    await shelf();
    const res = await owner(LOG, { play: play({ players: [{ name: 'Je\u0007ss', won: true }] }) });
    expect(res.errors[0]?.message).toBe('A name is plain text');
  });

  it('lists no plays of a game that can be no game', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    expect((await owner(LIST, { gameId: 'Bad!' })).data).toEqual({ plays: [] });
  });
});

describe('plays', () => {
  it('list the plays newest first, of one game or every game', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    await owner(LOG, { play: play({ id: ID_2, gameId: 'card-deck', playedOn: '2026-12-20' }) });
    await owner(LOG, {
      play: play({ id: '2d9f6e3a-8c3f-4e5c-9c77-3b4a5f6e7d8c', playedOn: '2026-12-01' }),
    });
    const all = await owner(LIST);
    expect((all.data?.plays as { playedOn: string }[]).map((p) => p.playedOn)).toEqual([
      '2026-12-20',
      '2026-12-19',
      '2026-12-01',
    ]);
    const azul = await owner(LIST, { gameId: 'azul' });
    expect((azul.data?.plays as { gameId: string }[]).map((p) => p.gameId)).toEqual(['azul', 'azul']);
  });

  it('answer an empty log', async () => {
    await shelf();
    expect((await owner(LIST)).data).toEqual({ plays: [] });
  });
});

describe('editPlay and deletePlay', () => {
  it('replace a play’s date and players, keeping its game and when it was saved', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    const res = await owner(EDIT, {
      play: { id: ID, playedOn: '2026-12-18', players: [{ name: 'Sam', score: 70, won: true }] },
    });
    expect(res.data).toEqual({
      editPlay: {
        id: ID,
        gameId: 'azul',
        part: '',
        playedOn: '2026-12-18',
        createdAt: NOW,
        chapter: '',
        houseRules: [],
        players: [{ name: 'Sam', score: 70, won: true }],
      },
    });
    expect(await (await api.db()).select().from(playPlayers)).toHaveLength(1);
  });

  it('refuse an edit of a play that isn’t in the log, or one breaking the rules', async () => {
    await shelf();
    const gone = await owner(EDIT, { play: { id: ID, playedOn: '2026-12-18', players } });
    expect([gone.status, codeOf(gone)]).toEqual([404, 'NO_PLAY']);
    await owner(LOG, { play: play() });
    const bad = await owner(EDIT, { play: { id: ID, playedOn: '2026-12-18', players: [{ name: 'Sam', won: false }] } });
    expect(codeOf(bad)).toBe('INVALID_PLAY');
    expect((await owner(LIST)).data).toMatchObject({ plays: [{ playedOn: '2026-12-19', players }] });
  });

  it('delete a play and its players, and answer true when it was gone already', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    expect((await owner(DELETE, { id: ID })).data).toEqual({ deletePlay: true });
    expect((await owner(DELETE, { id: ID })).data).toEqual({ deletePlay: true });
    const db = await api.db();
    expect([await db.select().from(plays), await db.select().from(playPlayers)]).toEqual([[], []]);
  });
});

describe('a visitor reading the log', () => {
  it('sees who played and won, and not what the page never shows them', async () => {
    await shelf();
    await owner(LOG, { play: play({ chapter: 'game-4', houseRules: ['Split by cost'] }) });
    await owner(LOG, { play: play({ id: ID_2 }) });
    const res = await api.run(LIST);
    expect(res.errors).toEqual([]);
    const [newer, older] = (res.data as { plays: Record<string, unknown>[] }).plays;
    // The same order, but not when each was saved, the campaign game or the house rules.
    expect([newer.createdAt, older.createdAt]).toEqual([2, 1]);
    expect(older).toMatchObject({ chapter: '', houseRules: [] });
    expect(older.players).toEqual(((await owner(LIST)).data as { plays: { players: unknown }[] }).plays[1].players);
  });

  it('is sent only as JSON', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    const res = await api.fetch(`/api/graphql?${new URLSearchParams({ query: LIST })}`, {
      headers: { 'x-graphql-yoga-csrf': '1' },
    });
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('Sam');
  });
});

describe('every play operation that changes the log', () => {
  it.each([
    ['logPlay', LOG, { play: play() }],
    ['editPlay', EDIT, { play: { id: ID, playedOn: '2026-12-18', players } }],
    ['deletePlay', DELETE, { id: ID }],
  ])('%s is the owner’s alone, and only as JSON', async (_, query, variables) => {
    await shelf();
    const anyone = await api.run(query, variables);
    expect([anyone.status, codeOf(anyone)]).toEqual([403, 'FORBIDDEN']);
    const form = await api.run(query, variables, { cookie: OWNER_COOKIE, contentType: 'text/plain' });
    expect(form.status).toBe(415);
    expect(await (await api.db()).select().from(plays)).toEqual([]);
  });

  it('refuses a GET of the log, even with the owner’s cookie', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    const res = await api.fetch(`/api/graphql?${new URLSearchParams({ query: LIST })}`, {
      headers: { 'x-graphql-yoga-csrf': '1', cookie: OWNER_COOKIE },
    });
    const body = await res.text();
    expect(res.status).toBe(403);
    expect(body).not.toContain('Sam');
  });

  it('never names a player in a refusal', async () => {
    await shelf();
    const res = await owner(LOG, { play: play({ gameId: 'seti', players: [{ name: 'Priya', won: true }] }) });
    expect(JSON.stringify(res.errors)).not.toContain('Priya');
  });
});

describe('removeGame', () => {
  it('deletes a game’s plays and their players, leaving the other games’', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    await owner(LOG, { play: play({ id: ID_2, gameId: 'card-deck' }) });
    await removeGame(api.deps.suggestions, 'azul');
    const db = await api.db();
    expect((await db.select().from(plays)).map((p) => p.id)).toEqual([ID_2]);
    expect([...new Set((await db.select().from(playPlayers)).map((p) => p.playId))]).toEqual([ID_2]);
  });
});

describe('starting a campaign over', () => {
  const STARTED = `query($gameId: String!) { campaignStart(gameId: $gameId) }`;
  const START = `mutation($gameId: String!) { startCampaign(gameId: $gameId) }`;

  it('answers null until it is started, then when, and keeps the plays', async () => {
    await shelf();
    await owner(LOG, { play: play() });
    expect(await owner(STARTED, { gameId: 'azul' })).toMatchObject({ data: { campaignStart: null }, errors: [] });
    expect(await owner(START, { gameId: 'azul' })).toMatchObject({ data: { startCampaign: NOW }, errors: [] });
    expect(await owner(STARTED, { gameId: 'azul' })).toMatchObject({ data: { campaignStart: NOW } });
    // A second time moves it, with one row a game.
    expect(await owner(START, { gameId: 'azul' })).toMatchObject({ data: { startCampaign: NOW }, errors: [] });
    const db = await api.db();
    expect(await db.select().from(campaignStarts)).toEqual([{ gameId: 'azul', startedAt: NOW }]);
    expect(await db.select().from(plays)).toHaveLength(1);
  });

  it('is the owner’s alone, and only for a game in the collection', async () => {
    await shelf();
    for (const query of [STARTED, START]) {
      expect((await api.run(query, { gameId: 'azul' })).errors).not.toEqual([]);
    }
    expect(codeOf(await owner(START, { gameId: 'wingspan' }))).toBe('NOT_IN_COLLECTION');
    expect(codeOf(await owner(START, { gameId: 'no-such-game' }))).toBe('NO_GAME');
  });
});
