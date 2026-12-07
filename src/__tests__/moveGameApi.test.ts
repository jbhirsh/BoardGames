// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A file delete that fails is reported through reportError: spied here,
// still the real one, so a test can see what it was given.
vi.mock('../../api/_lib/sentry.js', async (importActual) => {
  const actual = await importActual<typeof import('../../api/_lib/sentry')>();
  return { ...actual, reportError: vi.fn(actual.reportError) };
});
import { eq } from 'drizzle-orm';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { bggInfo, games, rulebooks, rulebookText, votes, writeUpDrafts } from '../../api/_db/schema';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { artPath, contentHash, type FileStoreDeps } from '../../api/_lib/blobFiles';
import { reportError } from '../../api/_lib/sentry';
import { ArtFailure, type ArtDeps, type ArtSource } from '../../api/_lib/boxArt';
import { ApiError } from '../../api/_resolvers/errors';
import { listGames } from '../../api/_resolvers/games';
import { moveGame } from '../../api/_resolvers/moves';
import { removeGame } from '../../api/_resolvers/removal';
import { editGame } from '../../api/_resolvers/suggestions';
import { castVote } from '../../api/_resolvers/votes';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { meanwhile } from './helpers/meanwhile';
import { curated, seed as seedRows } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

// Moving a game between the wishlist, Coming Soon and the collection (#375),
// on a real migrated database: each move, the double tap, what the games query
// needs of the moved game, and what the owner may do with any collection game,
// imported or moved on the site.

const COLLECTION = seed.collection as CollectionGame[];
const IMPORTED_ARRIVING = COLLECTION.find((g) => g.status === 'ARRIVING')!;
const IMPORTED_OWNED = COLLECTION.find((g) => g.status === 'OWNED')!;

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  vi.mocked(reportError).mockClear();
});
afterEach(() => db.close());
const deps = (art: ArtDeps | null = null, files: FileStoreDeps | null = null) => ({
  db: async () => db.db,
  mailer: null,
  baseUrl: () => 'https://games.example',
  art,
  files,
});

/** The test's database, running `before` just ahead of each UPDATE: another tab, between a move's read and its write. */
const between = (before: () => Promise<unknown>): LibSQLDatabase => meanwhile(db.db, 'update', before);

/** Box art already in the store, as the indexing run records it, for a game with this id. */
const STORED = '0123456789ab';
const storedArt = (id: string) => ({ artPath: artPath(id, STORED), artHash: STORED });

/** A wishlist game whose box art is in the store already: the moves below fetch nothing. */
const wish = (over: Parameters<typeof curated>[0] = {}) => curated({ ...storedArt(over.id ?? 'seti'), ...over });

async function refusal(p: Promise<unknown>): Promise<[number, string]> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ApiError) return [err.status, err.message];
    throw err;
  }
  throw new Error('expected a refusal');
}

/** What a call came to: 'moved', or what it refused with. */
const settled = (p: Promise<unknown>) =>
  p.then(
    () => 'moved' as const,
    (err: unknown) => (err instanceof ApiError ? ([err.status, err.message] as const) : Promise.reject(err)),
  );

const rowOf = async (id: string) => (await db.db.select().from(games).where(eq(games.id, id)))[0];

/** The moved game, with the collection imported first, as production has it. */
async function withCollection(...gameRows: ReturnType<typeof curated>[]) {
  await importCollection(db.db, COLLECTION, { indexed: true });
  await seedRows(db.db, { gameRows });
}

describe('moveGame to Coming Soon ("We bought it")', () => {
  it('files the game under the chosen group, last in the collection, with what the games query needs', async () => {
    await withCollection(wish());
    expect(await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat', arriving: ' 2026-12-24 ' })).toEqual({
      id: 'seti',
      name: 'SETI: Search for Extraterrestrial Intelligence',
      status: 'arriving',
    });
    expect(await rowOf('seti')).toMatchObject({
      status: 'arriving',
      collectionGroup: 'strat',
      arriving: '2026-12-24',
      position: COLLECTION.length,
      short: 'Search the stars.',
      bggSummary: false,
      video: 'how to play SETI',
    });
    const answer = await listGames(deps(), null);
    expect(answer.wishlist).toEqual([]);
    expect(answer.collection.at(-1)).toMatchObject({
      id: 'seti',
      status: 'ARRIVING',
      arriving: '2026-12-24',
      group: 'strat',
      image: '/images/wishlist/seti.jpg',
      rulebooks: [],
      subgames: [],
      detail: [],
    });
  });

  it("takes BoardGameGeek's summary, and the wishlist card's words when there is nothing to say", async () => {
    await seedRows(db.db, {
      gameRows: [
        wish({ id: 'a', name: 'Alpha', description: '', bggId: 1, source: 'owner', video: null }),
        wish({ id: 'b', name: 'Beta', description: '  Hello there. More.', bggId: null }),
        wish({ id: 'c', name: 'Gamma', description: '', bggId: null, source: 'friend' }),
      ],
    });
    await db.db.insert(bggInfo).values({ bggId: 1, name: 'Alpha', summary: 'A fine game.', honours: [], fetchedAt: 1 });
    for (const id of ['a', 'b', 'c']) await moveGame(deps(), { id, to: 'arriving', group: 'party' });
    expect(await rowOf('a')).toMatchObject({
      short: 'A fine game.',
      bggSummary: true,
      video: 'how to play Alpha board game',
      arriving: null,
      position: 0,
    });
    expect(await rowOf('b')).toMatchObject({ short: 'Hello there.', bggSummary: false, position: 1 });
    expect(await rowOf('c')).toMatchObject({ short: 'No description yet.', position: 2 });
    const owner = await rowOf('a');
    expect(owner.description).toBe('');
  });

  it('infers the group from the keywords when none is sent, and says why for an unknown one or a bad date', async () => {
    await withCollection(wish());
    const move = (extra: object) => moveGame(deps(), { id: 'seti', to: 'arriving', ...extra });
    const groups = 'choose a group: social, word, party, strat, coop';
    expect(await refusal(move({ group: 'two-player' }))).toEqual([400, groups]);
    for (const bad of ['x'.repeat(41), 'December 2', '2026-02-30'])
      expect(await refusal(move({ group: 'coop', arriving: bad }))).toEqual([
        400,
        'the arrival date is a day, as 2026-12-24',
      ]);
    for (const to of ['elsewhere', 'wanted', 'WANTED']) {
      expect(await refusal(moveGame(deps(), { id: 'seti', to, group: 'coop' }))).toEqual([
        400,
        'a game moves to Coming Soon or the collection',
      ]);
    }
    expect(await refusal(moveGame(deps(), { id: 'Bad Id', to: 'arriving', group: 'coop' }))).toEqual([
      400,
      'invalid id',
    ]);
    expect(await refusal(moveGame(deps(), { id: 'nope', to: 'arriving', group: 'coop' }))).toEqual([
      404,
      'game not found',
    ]);
    expect((await rowOf('seti')).status).toBe('wanted');
  });

  it.each([
    ['players', { players: null }, 'its players'],
    ['playing time', { dur: null }, 'its playing time'],
    ['a game of unknown length', { minutes: 0 }, 'its playing time'],
    ['box art', { image: null }, 'its box art'],
  ])('refuses a game with no %s, so the games query never breaks', async (_n, over, what) => {
    await withCollection(wish(over));
    expect(await refusal(moveGame(deps(), { id: 'seti', to: 'arriving', group: 'coop' }))).toEqual([
      409,
      `SETI: Search for Extraterrestrial Intelligence needs ${what} before it can move: edit it on the wishlist first`,
    ]);
    expect((await rowOf('seti')).status).toBe('wanted');
  });

  it('names everything it lacks at once', async () => {
    await seedRows(db.db, { gameRows: [wish({ players: null, image: null, dur: null })] });
    expect((await refusal(moveGame(deps(), { id: 'seti', to: 'arriving', group: 'coop' })))[1]).toContain(
      'needs its players and its playing time and its box art',
    );
  });

  it('moves once on a double tap, the second saying where the game is now', async () => {
    await withCollection(wish(), wish({ id: 'other', name: 'Other Game', bggId: null }));
    const taps = await Promise.all([
      settled(moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat' })),
      settled(moveGame(deps(), { id: 'seti', to: 'arriving', group: 'coop' })),
    ]);
    expect(taps.filter((t) => t === 'moved')).toHaveLength(1);
    expect(taps.filter((t) => t !== 'moved')).toEqual([
      [409, 'SETI: Search for Extraterrestrial Intelligence is on its way now'],
    ]);
    // Two games moved one after the other take places one apart.
    await moveGame(deps(), { id: 'other', to: 'arriving', group: 'coop' });
    expect([(await rowOf('seti')).position, (await rowOf('other')).position]).toEqual([
      COLLECTION.length,
      COLLECTION.length + 1,
    ]);
  });

  it('refuses a game that is not on the wishlist, saying where it is', async () => {
    await withCollection(wish({ id: 'gone', status: 'removed' }));
    for (const [id, where] of [
      [IMPORTED_OWNED.id, 'in our collection'],
      [IMPORTED_ARRIVING.id, 'on its way'],
      ['gone', 'taken off the list'],
    ]) {
      const [status, message] = await refusal(moveGame(deps(), { id, to: 'arriving', group: 'coop' }));
      expect([status, message.endsWith(`is ${where} now`)]).toEqual([409, true]);
    }
  });
});

describe('moveGame to the collection ("It\'s arrived")', () => {
  const moveTwice = async () => {
    await withCollection(wish());
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat', arriving: '2026-12-24' });
  };

  it('puts the game on the shelf and clears its due label, keeping its place and group', async () => {
    await moveTwice();
    await moveGame(deps(), { id: 'seti', to: 'owned' });
    expect(await rowOf('seti')).toMatchObject({
      status: 'owned',
      arriving: null,
      collectionGroup: 'strat',
      position: COLLECTION.length,
    });
    expect((await listGames(deps(), null)).collection.at(-1)).toMatchObject({
      id: 'seti',
      status: 'OWNED',
      arriving: null,
    });
    const [status, message] = await refusal(moveGame(deps(), { id: 'seti', to: 'owned' }));
    expect([status, message.endsWith('is in our collection now')]).toEqual([409, true]);
  });

  it('saves the group chosen with the move, in the same update', async () => {
    await moveTwice();
    expect(await moveGame(deps(), { id: 'seti', to: 'owned', group: 'coop' })).toMatchObject({ status: 'owned' });
    expect(await rowOf('seti')).toMatchObject({ status: 'owned', arriving: null, collectionGroup: 'coop' });
  });

  it('changes nothing when the move is refused, its due label and group as they were', async () => {
    await moveTwice();
    const before = await rowOf('seti');
    expect(await refusal(moveGame(deps(), { id: 'seti', to: 'owned', group: 'heavy' }))).toEqual([
      400,
      'choose a group: social, word, party, strat, coop',
    ]);
    expect(await rowOf('seti')).toEqual(before);
    // Removed from another tab before the move starts: the move finds no game, and writes none.
    await removeGame(deps(), 'seti');
    expect(await refusal(moveGame(deps(), { id: 'seti', to: 'owned', group: 'coop' }))).toEqual([
      404,
      'game not found',
    ]);
    expect(await rowOf('seti')).toBeUndefined();
  });

  it("answers a game removed between the move's read and its UPDATE as not found, writing nothing", async () => {
    await moveTwice();
    const removing = between(() => removeGame(deps(), 'seti'));
    expect(await refusal(moveGame({ ...deps(), db: async () => removing }, { id: 'seti', to: 'owned' }))).toEqual([
      404,
      'game not found',
    ]);
    expect(await rowOf('seti')).toBeUndefined();
  });

  it('says where a game is when an old Remove left its row, between the read and the UPDATE', async () => {
    await moveTwice();
    const leaving = between(() => db.db.update(games).set({ status: 'removed' }).where(eq(games.id, 'seti')));
    expect(await refusal(moveGame({ ...deps(), db: async () => leaving }, { id: 'seti', to: 'owned' }))).toEqual([
      409,
      'SETI: Search for Extraterrestrial Intelligence is taken off the list now',
    ]);
  });

  it('never sends a game back to the wishlist, from Coming Soon or the collection', async () => {
    await moveTwice();
    expect((await refusal(moveGame(deps(), { id: 'seti', to: 'wanted' })))[0]).toBe(400);
    await moveGame(deps(), { id: 'seti', to: 'owned' });
    expect((await refusal(moveGame(deps(), { id: 'seti', to: 'wanted' })))[0]).toBe(400);
    expect((await rowOf('seti')).status).toBe('owned');
  });

  it('lets an imported game on its way arrive', async () => {
    await withCollection();
    await moveGame(deps(), { id: IMPORTED_ARRIVING.id, to: 'owned' });
    expect(await rowOf(IMPORTED_ARRIVING.id)).toMatchObject({ status: 'owned', arriving: null });
  });

  it("answers a double tap on It's arrived once", async () => {
    await moveTwice();
    const taps = await Promise.all([
      settled(moveGame(deps(), { id: 'seti', to: 'owned' })),
      settled(moveGame(deps(), { id: 'seti', to: 'owned' })),
    ]);
    expect(taps.filter((t) => t === 'moved')).toHaveLength(1);
    expect(taps.filter((t) => t !== 'moved')).toEqual([
      [409, 'SETI: Search for Extraterrestrial Intelligence is in our collection now'],
    ]);
  });
});

describe('a move that loses a race, and what it says', () => {
  /** The database with `onUpdate` run ahead of each UPDATE and `onSelect` ahead of each SELECT. */
  const racing = (onUpdate: () => Promise<unknown>, onSelect: () => Promise<unknown>): LibSQLDatabase =>
    meanwhile(meanwhile(db.db, 'update', onUpdate), 'select', onSelect);
  const NAME = 'SETI: Search for Extraterrestrial Intelligence';
  const onItsWay = (over: Parameters<typeof curated>[0] = {}) =>
    curated({
      ...storedArt('seti'),
      status: 'arriving',
      collectionGroup: 'strat',
      short: 'Soon.',
      position: 99,
      ...over,
    });

  it('names what a wishlist game lost since it was read', async () => {
    await withCollection(wish());
    const losing = between(() => db.db.update(games).set({ players: null }).where(eq(games.id, 'seti')));
    expect(
      await refusal(moveGame({ ...deps(), db: async () => losing }, { id: 'seti', to: 'arriving', group: 'coop' })),
    ).toEqual([409, `${NAME} needs its players before it can move: edit it on the wishlist first`]);
    expect((await rowOf('seti')).status).toBe('wanted');
  });

  it('says the game changed just now when it lost something and had it back by the time it is looked at', async () => {
    await withCollection(wish());
    let lost = false;
    const flicker = racing(
      async () => {
        lost = true;
        await db.db.update(games).set({ players: null }).where(eq(games.id, 'seti'));
      },
      async () => {
        if (!lost) return;
        lost = false;
        await db.db.update(games).set({ players: '1–4' }).where(eq(games.id, 'seti'));
      },
    );
    expect(
      await refusal(moveGame({ ...deps(), db: async () => flicker }, { id: 'seti', to: 'arriving', group: 'coop' })),
    ).toEqual([409, `${NAME} changed just now: look again`]);
  });

  it("asks nothing of a game's details when it is It's arrived that lost the race", async () => {
    await withCollection(onItsWay({ players: null }));
    let moved = false;
    const flicker = racing(
      async () => {
        moved = true;
        await db.db.update(games).set({ status: 'wanted' }).where(eq(games.id, 'seti'));
      },
      async () => {
        if (!moved) return;
        moved = false;
        await db.db.update(games).set({ status: 'arriving' }).where(eq(games.id, 'seti'));
      },
    );
    expect(await refusal(moveGame({ ...deps(), db: async () => flicker }, { id: 'seti', to: 'owned' }))).toEqual([
      409,
      `${NAME} changed just now: look again`,
    ]);
  });

  it('takes a due date, and a blank one as none', async () => {
    await withCollection(wish());
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat', arriving: '2026-12-24' });
    expect((await rowOf('seti')).arriving).toBe('2026-12-24');
    expect(await editGame(deps(), { id: 'seti', arriving: '   ' })).toMatchObject({ id: 'seti' });
    expect((await rowOf('seti')).arriving).toBeNull();
  });

  it('infers the group when none or null is sent, and takes the date only for Coming Soon', async () => {
    await withCollection(wish());
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: null, arriving: '2026-12-24' });
    expect(await rowOf('seti')).toMatchObject({ status: 'arriving', arriving: '2026-12-24' });
    expect((await rowOf('seti')).collectionGroup).toBeTruthy();
    await db.db.delete(games).where(eq(games.id, 'seti'));
    await seedRows(db.db, { gameRows: [wish()] });
    await moveGame(deps(), { id: 'seti', to: 'owned', arriving: '2026-12-24' });
    expect(await rowOf('seti')).toMatchObject({ status: 'owned', arriving: null });
  });

  it('refuses a `to` that is not text but reads as a place', async () => {
    await withCollection(wish());
    expect(await refusal(moveGame(deps(), { id: 'seti', to: ['arriving'], group: 'coop' }))).toEqual([
      400,
      'a game moves to Coming Soon or the collection',
    ]);
    expect((await rowOf('seti')).status).toBe('wanted');
  });

  it("takes a null due label as none, and a null group on It's arrived as keeping the group", async () => {
    await withCollection(wish());
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat', arriving: null });
    expect((await rowOf('seti')).arriving).toBeNull();
    await moveGame(deps(), { id: 'seti', to: 'owned', group: null });
    expect(await rowOf('seti')).toMatchObject({ status: 'owned', collectionGroup: 'strat' });
  });
});

describe('the words a moved game takes when BoardGameGeek has few', () => {
  it('trims its summary, and falls back to the description when the summary is blank or none', async () => {
    await seedRows(db.db, {
      gameRows: [
        curated({ ...storedArt('a'), id: 'a', name: 'Alpha', bggId: 11, description: 'Alpha text. More.' }),
        curated({ ...storedArt('b'), id: 'b', name: 'Beta', bggId: 12, description: 'Beta text. More.' }),
        curated({ ...storedArt('c'), id: 'c', name: 'Gamma', bggId: 13, description: 'Gamma text. More.' }),
      ],
    });
    await db.db.insert(bggInfo).values([
      { bggId: 11, name: 'Alpha', summary: '  Padded summary.  ', honours: [], fetchedAt: 1 },
      { bggId: 12, name: 'Beta', summary: '   ', honours: [], fetchedAt: 1 },
      { bggId: 13, name: 'Gamma', summary: null, honours: [], fetchedAt: 1 },
    ]);
    for (const id of ['a', 'b', 'c']) await moveGame(deps(), { id, to: 'arriving', group: 'party' });
    expect(await rowOf('a')).toMatchObject({ short: 'Padded summary.', bggSummary: true });
    expect(await rowOf('b')).toMatchObject({ short: 'Beta text.', bggSummary: false });
    expect(await rowOf('c')).toMatchObject({ short: 'Gamma text.', bggSummary: false });
  });

  it('keeps a line the owner wrote, trimmed, over BoardGameGeek’s, and says it is not BoardGameGeek’s', async () => {
    await seedRows(db.db, {
      gameRows: [
        curated({ ...storedArt('a'), id: 'a', name: 'Alpha', bggId: 11, short: '  Mine.  ' }),
        curated({ ...storedArt('b'), id: 'b', name: 'Beta', bggId: 12, short: '   ' }),
      ],
    });
    await db.db.insert(bggInfo).values([
      { bggId: 11, name: 'Alpha', summary: 'Theirs.', honours: [], fetchedAt: 1 },
      { bggId: 12, name: 'Beta', summary: 'Theirs too.', honours: [], fetchedAt: 1 },
    ]);
    for (const id of ['a', 'b']) await moveGame(deps(), { id, to: 'arriving', group: 'party' });
    expect(await rowOf('a')).toMatchObject({ short: 'Mine.', bggSummary: false });
    expect(await rowOf('b')).toMatchObject({ short: 'Theirs too.', bggSummary: true });
  });

  it('says an owner-added game was added by the owner, and a blank description of another is none yet', async () => {
    await seedRows(db.db, {
      gameRows: [
        curated({ ...storedArt('a'), id: 'a', name: 'Alpha', bggId: null, description: '', source: 'owner' }),
        curated({ ...storedArt('b'), id: 'b', name: 'Beta', bggId: null, description: '   ', source: 'friend' }),
      ],
    });
    for (const id of ['a', 'b']) await moveGame(deps(), { id, to: 'arriving', group: 'party' });
    expect((await rowOf('a')).short).toBe('Added by the owner.');
    expect((await rowOf('b')).short).toBe('No description yet.');
  });
});

describe('votes', () => {
  it('stay with the game, which takes no new ones on Coming Soon', async () => {
    await withCollection(wish());
    const ANON = 'browser-aaaa';
    await castVote(db.db, { itemId: 'seti', anonId: ANON, vote: 1 });
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat' });
    expect(await db.db.select().from(votes).where(eq(votes.gameId, 'seti'))).toHaveLength(1);
    expect(await refusal(castVote(db.db, { itemId: 'seti', anonId: 'browser-bbbb', vote: 1 }))).toEqual([
      404,
      'unknown itemId',
    ]);
  });
});

describe('what the owner may do with any collection game', () => {
  it('is removed from Coming Soon or the collection, its row deleted', async () => {
    await withCollection(wish());
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat' });
    await removeGame(deps(), 'seti');
    expect(await rowOf('seti')).toBeUndefined();
    expect((await listGames(deps(), null)).collection).toHaveLength(COLLECTION.length);
    expect(await refusal(removeGame(deps(), 'seti'))).toEqual([404, 'game not found']);
  });

  it('removes a game that came with the collection, on its way or on the shelf, and edits it like any other (#456)', async () => {
    await withCollection();
    const [a, b] = [IMPORTED_ARRIVING.id, IMPORTED_OWNED.id];
    const before = await rowOf(a);
    expect(await editGame(deps(), { id: a, arriving: '2026-12-24' })).toMatchObject({ id: a });
    // Only the date changes: its write-up, rulebooks and games inside it stay.
    expect(await rowOf(a)).toEqual({ ...before, arriving: '2026-12-24' });
    expect(await editGame(deps(), { id: a, arriving: '' })).toMatchObject({ id: a });
    expect((await rowOf(a)).arriving).toBeNull();
    await editGame(deps(), { id: b, game: 'Renamed' });
    expect((await rowOf(b)).name).toBe('Renamed');
    await removeGame(deps(), a);
    await removeGame(deps(), b);
    expect([await rowOf(a), await rowOf(b)]).toEqual([undefined, undefined]);
    const listed = (await listGames(deps(), null)).collection.map((g) => g.id);
    expect([listed.includes(a), listed.includes(b), listed.length]).toEqual([false, false, COLLECTION.length - 2]);
  });

  it('removes a wishlist game with a rulebook and a draft, leaving nothing of them behind (#456)', async () => {
    await withCollection(wish());
    const d = db.db;
    await d.insert(rulebooks).values({ key: 'seti-rules', gameId: 'seti', position: 0, inSite: true });
    await d.insert(rulebookText).values({ key: 'seti-rules', text: '[Page 1] Listen.' });
    await d.insert(writeUpDrafts).values({ gameId: 'seti', sections: [], unsourced: [], createdAt: 1 });
    await removeGame(deps(), 'seti');
    expect([
      await rowOf('seti'),
      await d.select().from(rulebooks).where(eq(rulebooks.gameId, 'seti')),
      await d.select().from(rulebookText).where(eq(rulebookText.key, 'seti-rules')),
      await d.select().from(writeUpDrafts).where(eq(writeUpDrafts.gameId, 'seti')),
    ]).toEqual([undefined, [], [], []]);
  });

  it('refuses an arrival date for a game that is not on its way, and a bad one', async () => {
    await withCollection(wish());
    expect((await refusal(editGame(deps(), { id: 'seti', arriving: '2026-12-24' })))[0]).toBe(400);
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat' });
    expect(await refusal(editGame(deps(), { id: 'seti', arriving: 'Friday' }))).toEqual([
      400,
      'the arrival date is a day, as 2026-12-24',
    ]);
    await moveGame(deps(), { id: 'seti', to: 'owned' });
    expect((await refusal(editGame(deps(), { id: 'seti', arriving: '2026-12-24' })))[0]).toBe(400);
  });

  it('files an edited game under the heading its facts give, never one the owner picks', async () => {
    await withCollection(wish());
    await editGame(deps(), { id: 'seti', details: { kw: ['cooperative'], max: 4 } });
    expect((await rowOf('seti')).section).toBe('coop');
    await moveGame(deps(), { id: 'seti', to: 'arriving' });
    expect((await rowOf('seti')).collectionGroup).toBe('coop');
    await editGame(deps(), { id: 'seti', details: { kw: ['word'] } });
    expect((await rowOf('seti')).collectionGroup).toBe('word');
  });

  it('moves a wishlist game straight to the collection, with what the games query needs (#456)', async () => {
    await withCollection(wish());
    expect(await moveGame(deps(), { id: 'seti', to: 'owned' })).toMatchObject({ status: 'owned' });
    expect(await rowOf('seti')).toMatchObject({
      status: 'owned',
      arriving: null,
      position: COLLECTION.length,
      short: 'Search the stars.',
    });
    expect((await listGames(deps(), null)).collection.at(-1)).toMatchObject({ id: 'seti', status: 'OWNED' });
  });

  it('keeps the line the owner wrote when a game moves, with BoardGameGeek no longer standing in for it', async () => {
    await withCollection(wish());
    await editGame(deps(), { id: 'seti', details: { short: 'Listen for aliens.' } });
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat' });
    expect(await rowOf('seti')).toMatchObject({ short: 'Listen for aliens.', bggSummary: false });
  });
});

describe("a moved game's box art", () => {
  // A wishlist game's `image` is the lookup's thumbnail, about 200 px; the
  // art is cut from the full-size picture the image id it names leads to.
  const THUMB = 'https://cf.geekdo-images.com/abc__thumb/img/sig=/fit-in/200x150/filters:strip_icc()/pic8160466.jpg';
  const LARGE = 'https://cf.geekdo-images.com/abc__large/img/sig=/fit-in/1024x1024/filters:no_upscale()/pic8160466.jpg';
  const ENTRY_LARGE = 'https://cf.geekdo-images.com/def__large/img/sig=/fit-in/1024x1024/pic999.jpg';
  const picture = (b: Uint8Array) => new TextDecoder().decode(b);
  const webp = (text: string) => new TextEncoder().encode(text);
  const gone = () => Promise.reject(new ArtFailure('BoardGameGeek has no such picture (404)', { lasting: true }));
  const down = () => Promise.reject(new ArtFailure("BoardGameGeek's image server answered 503"));

  /** The lookup, fetch and store, faked: BoardGameGeek's full-size picture, its cut, and what the store was given. */
  function fakeArt(over: Partial<ArtDeps> = {}) {
    const stored = new Map<string, string>();
    const art = {
      deadline: vi.fn<ArtDeps['deadline']>(() => new AbortController().signal),
      locate: vi.fn<ArtDeps['locate']>(async (source) => new URL('picture' in source ? LARGE : ENTRY_LARGE)),
      download: vi.fn<ArtDeps['download']>(async (url) => webp(`picture at ${url.href}`)),
      convert: vi.fn<ArtDeps['convert']>(async (bytes) => webp(`webp of ${picture(bytes)}`)),
      put: vi.fn<ArtDeps['put']>(async (path, bytes) => {
        stored.set(path, picture(bytes));
      }),
    };
    if (over.deadline) art.deadline.mockImplementation(over.deadline);
    if (over.locate) art.locate.mockImplementation(over.locate);
    if (over.download) art.download.mockImplementation(over.download);
    if (over.convert) art.convert.mockImplementation(over.convert);
    if (over.put) art.put.mockImplementation(over.put);
    return { art, stored };
  }
  const cutOf = (url: string) => webp(`webp of picture at ${url}`);
  const CUT = cutOf(LARGE);
  const CUT_PATH = artPath('seti', contentHash(CUT));
  const NAME = 'SETI: Search for Extraterrestrial Intelligence';

  /** A wishlist game with no art in the store, BoardGameGeek's thumbnail as its image, and its entry. */
  const bare = (over: Parameters<typeof curated>[0] = {}) => curated({ image: THUMB, ...over });
  /** The same game on Coming Soon. */
  const onItsWay = (over: Parameters<typeof curated>[0] = {}) =>
    bare({ status: 'arriving', collectionGroup: 'strat', short: 'Search the stars.', position: 99, ...over });

  it("is cut from BoardGameGeek's full-size picture, not the thumbnail, and stored with the move", async () => {
    await withCollection(bare());
    const deadline = new AbortController().signal;
    const { art, stored } = fakeArt({ deadline: () => deadline });
    await moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' });
    expect(art.locate).toHaveBeenCalledWith({ picture: 8160466 }, deadline);
    expect(art.download).toHaveBeenCalledWith(new URL(LARGE), deadline);
    expect(art.download).not.toHaveBeenCalledWith(new URL(THUMB), deadline);
    expect(art.put).toHaveBeenCalledWith(CUT_PATH, CUT, deadline);
    expect([...stored]).toEqual([[CUT_PATH, picture(CUT)]]);
    expect(await rowOf('seti')).toMatchObject({
      status: 'arriving',
      artPath: CUT_PATH,
      artHash: contentHash(CUT),
      image: THUMB,
    });
    const base = 'https://store1.public.blob.vercel-storage.com';
    expect((await listGames(deps(), base)).collection.at(-1)).toMatchObject({
      id: 'seti',
      art: { url: `${base}/${CUT_PATH}`, hash: contentHash(CUT) },
    });
  });

  it("takes the entry's main picture for a game whose image isn't BoardGameGeek's", async () => {
    await withCollection(bare({ image: '/images/wishlist/seti.jpg', bggId: 418059 }));
    const { art } = fakeArt();
    await moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' });
    expect(art.locate.mock.calls.map(([source]) => source)).toEqual([{ item: 418059 }]);
    expect((await rowOf('seti')).artHash).toBe(contentHash(cutOf(ENTRY_LARGE)));
  });

  it.each([
    [
      'deleted',
      { locate: (source: ArtSource) => ('picture' in source ? gone() : Promise.resolve(new URL(ENTRY_LARGE))) },
    ],
    [
      'no picture after all',
      {
        convert: vi.fn((b: Uint8Array) =>
          picture(b).includes(LARGE)
            ? Promise.reject(new ArtFailure("BoardGameGeek's answer isn't a picture", { lasting: true }))
            : Promise.resolve(webp(`webp of ${picture(b)}`)),
        ),
      },
    ],
  ])("falls back to the entry's main picture when its image's is %s", async (_what, over) => {
    await withCollection(bare({ bggId: 418059 }));
    const { art } = fakeArt(over);
    await moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' });
    expect((await rowOf('seti')).artHash).toBe(contentHash(cutOf(ENTRY_LARGE)));
  });

  it('is fetched when a game on its way without it arrives', async () => {
    await withCollection(onItsWay());
    const { art } = fakeArt();
    await moveGame(deps(art), { id: 'seti', to: 'owned' });
    expect(await rowOf('seti')).toMatchObject({ status: 'owned', artPath: CUT_PATH, artHash: contentHash(CUT) });
  });

  it.each([
    ['nothing to fetch from', { image: '/images/wishlist/seti.jpg', bggId: null }, {}],
    ['a picture BoardGameGeek no longer has', {}, { locate: gone }],
  ])('lets a game on its way with %s arrive without art, as it was', async (_what, row, over) => {
    await withCollection(onItsWay(row));
    const { art, stored } = fakeArt(over);
    await moveGame(deps(art), { id: 'seti', to: 'owned' });
    expect(await rowOf('seti')).toMatchObject({ status: 'owned', artPath: null, artHash: null });
    expect(stored.size).toBe(0);
  });

  it('is left alone, and nothing fetched, when the game has it already', async () => {
    await withCollection(wish({ image: THUMB }));
    const { art } = fakeArt();
    await moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' });
    await moveGame(deps(art), { id: 'seti', to: 'owned' });
    expect(art.locate).not.toHaveBeenCalled();
    expect(art.download).not.toHaveBeenCalled();
    expect(art.put).not.toHaveBeenCalled();
    expect(await rowOf('seti')).toMatchObject({ status: 'owned', ...storedArt('seti') });
  });

  it('is fetched for neither move when the input is refused first', async () => {
    await withCollection(bare());
    const { art } = fakeArt();
    expect((await refusal(moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'heavy' })))[0]).toBe(400);
    expect(
      (await refusal(moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'coop', arriving: 'x'.repeat(41) })))[0],
    ).toBe(400);
    expect(art.locate).not.toHaveBeenCalled();
  });

  /** Moves the bare game with `art`, expecting a refusal, and checks the row is as it was. */
  async function refusedWith(art: ArtDeps | null, over: Parameters<typeof curated>[0] = {}) {
    await withCollection(bare(over));
    const before = await rowOf('seti');
    const answer = await refusal(moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' }));
    expect(await rowOf('seti')).toEqual(before);
    return answer;
  }

  it.each([
    ['a path the app used to serve', '/images/wishlist/seti.jpg'],
    ['another host', 'https://example.com/pic1.jpg'],
    // Plain http can't be stored (validation.ts's IMAGE_RE): artSources' own tests cover it.
  ])('refuses a wishlist game whose image is %s and that has no entry, fetching nothing', async (_what, image) => {
    const { art } = fakeArt();
    expect(await refusedWith(art, { image, bggId: null })).toEqual([
      409,
      `${NAME} has no box art in the store and none on BoardGameGeek to take (no BoardGameGeek link or entry): give it its BoardGameGeek entry on the wishlist first`,
    ]);
    expect(art.locate).not.toHaveBeenCalled();
  });

  it('refuses a wishlist game BoardGameGeek has no picture for, by its image or its entry, saying so', async () => {
    const { art } = fakeArt({ locate: gone });
    expect(await refusedWith(art)).toEqual([
      409,
      `${NAME} has no box art in the store and none on BoardGameGeek to take (BoardGameGeek has no such picture (404)): give it its BoardGameGeek entry on the wishlist first`,
    ]);
    expect(art.locate.mock.calls.map(([source]) => source)).toEqual([{ picture: 8160466 }, { item: 418059 }]);
  });

  it('refuses, leaving the row, where there is no store to put it in', async () => {
    expect(await refusedWith(null)).toEqual([
      503,
      `${NAME} didn't move: this deployment has no file store for its box art`,
    ]);
  });

  it.each([
    ['its lookup', { locate: down }],
    ['its download', { download: () => Promise.reject(new ArtFailure("BoardGameGeek's image server didn't answer")) }],
  ])(
    'refuses with a 502 to try again, storing nothing, when BoardGameGeek fails for the moment in %s',
    async (_what, over) => {
      const { art, stored } = fakeArt(over);
      const [status, message] = await refusedWith(art);
      expect(status).toBe(502);
      expect(message.startsWith(`${NAME} didn't move: its box art couldn't be fetched (BoardGameGeek`)).toBe(true);
      expect(message.endsWith('). Try again in a minute.')).toBe(true);
      expect(stored.size).toBe(0);
    },
  );

  it('refuses, leaving the row, when the store fails for the moment, keeping why', async () => {
    const cause = new ArtFailure("the file store didn't take it");
    const { art } = fakeArt({ put: () => Promise.reject(cause) });
    await withCollection(bare());
    const err = await moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect([(err as ApiError).status, (err as ApiError).message, (err as ApiError).cause]).toEqual([
      502,
      `${NAME} didn't move: its box art couldn't be saved (the file store didn't take it). Try again in a minute.`,
      cause,
    ]);
    expect((await rowOf('seti')).status).toBe('wanted');
  });

  it.each([
    ['before the store is written', 'fetched', 0],
    ['while the store is written', 'saved', 1],
  ])('refuses, leaving the row, when its time runs out %s', async (_what, step, writes) => {
    await withCollection(bare());
    const clock = new AbortController();
    const { art, stored } = fakeArt({
      deadline: () => clock.signal,
      convert: async (bytes) => {
        if (step === 'fetched') clock.abort(new DOMException('late', 'TimeoutError'));
        return webp(`webp of ${picture(bytes)}`);
      },
      put: async (path, bytes) => {
        stored.set(path, picture(bytes));
        clock.abort(new DOMException('late', 'TimeoutError'));
      },
    });
    expect(await refusal(moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' }))).toEqual([
      502,
      `${NAME} didn't move: its box art couldn't be ${step} (it took too long). Try again in a minute.`,
    ]);
    expect(stored.size).toBe(writes);
    expect((await rowOf('seti')).status).toBe('wanted');
  });

  it.each([
    ['the store refusing its token', 'put', new Error('Vercel Blob: Access denied')],
    ['a fault of its own', 'convert', new RangeError('a bug')],
  ])('passes %s on, for the operation to report, leaving the row', async (_what, step, error) => {
    await withCollection(bare());
    const { art } = fakeArt({ [step]: () => Promise.reject(error) });
    await expect(moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' })).rejects.toBe(error);
    expect((await rowOf('seti')).status).toBe('wanted');
  });

  it('is deleted again when the game is removed before the move writes it, a failed delete reported', async () => {
    await withCollection(bare());
    const files = {
      list: vi.fn(async () => [] as string[]),
      del: vi.fn(async (paths: string[]) => {
        void paths;
      }),
    } satisfies FileStoreDeps;
    // Removed from another tab once the art is in the store, before the move's UPDATE.
    const removedOnPut = () => fakeArt({ put: async () => void (await removeGame(deps(), 'seti')) }).art;
    expect(
      await refusal(moveGame(deps(removedOnPut(), files), { id: 'seti', to: 'arriving', group: 'strat' })),
    ).toEqual([404, 'game not found']);
    expect(files.del).toHaveBeenCalledWith([CUT_PATH]);
    expect(reportError).not.toHaveBeenCalled();

    await seedRows(db.db, { gameRows: [bare()] });
    const storeDown = new Error('store down');
    files.del.mockRejectedValueOnce(storeDown);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      (await refusal(moveGame(deps(removedOnPut(), files), { id: 'seti', to: 'arriving', group: 'strat' })))[0],
    ).toBe(404);
    const [label, err] = vi.mocked(reportError).mock.calls[0] as [string, Error];
    expect([label, err.message]).toEqual([
      'moveGame: deleting the box art of a game removed during its move failed',
      `${NAME} (seti) was removed during its move, but the box art the move saved is left in the store: ${CUT_PATH}`,
    ]);
    expect(err.cause).toBe(storeDown);
    logged.mockRestore();

    // Where removals delete no files (not production), neither does the move.
    await seedRows(db.db, { gameRows: [bare()] });
    files.del.mockClear();
    expect(
      (await refusal(moveGame(deps(removedOnPut(), null), { id: 'seti', to: 'arriving', group: 'strat' })))[0],
    ).toBe(404);
    expect(files.del).not.toHaveBeenCalled();
  });

  // Only an imported game on its way can lack one of the two: the wishlist's move checks the row whole.
  it.each([
    ['a path but no hash', { artPath: artPath('seti', STORED), artHash: null }],
    ['a hash but no path', { artPath: null, artHash: STORED }],
  ])("is fetched on It's arrived for a game whose row has %s", async (_n, over) => {
    await withCollection(onItsWay(over));
    const { art } = fakeArt();
    await moveGame(deps(art), { id: 'seti', to: 'owned' });
    expect(art.locate).toHaveBeenCalledTimes(1);
    expect(await rowOf('seti')).toMatchObject({ status: 'owned', artPath: CUT_PATH, artHash: contentHash(CUT) });
  });

  it('fetches nothing for a game that lacks details, refusing before it reaches for the art', async () => {
    await withCollection(bare({ players: null }));
    const { art } = fakeArt();
    expect(await refusal(moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' }))).toEqual([
      409,
      `${NAME} needs its players before it can move: edit it on the wishlist first`,
    ]);
    expect(art.locate).not.toHaveBeenCalled();
    expect(art.put).not.toHaveBeenCalled();
  });

  it('is left in the store, not deleted, when the game was only moved meanwhile, not removed', async () => {
    await withCollection(bare());
    const files = { list: vi.fn(async () => [] as string[]), del: vi.fn(async (paths: string[]) => void paths) };
    const { art } = fakeArt();
    const moving = between(() => db.db.update(games).set({ status: 'arriving' }).where(eq(games.id, 'seti')));
    expect(
      await refusal(
        moveGame({ ...deps(art, files), db: async () => moving }, { id: 'seti', to: 'arriving', group: 'strat' }),
      ),
    ).toEqual([409, `${NAME} is on its way now`]);
    expect(art.put).toHaveBeenCalledTimes(1);
    expect(files.del).not.toHaveBeenCalled();
  });

  it('deletes nothing from the store for a game removed meanwhile that had its art already', async () => {
    await withCollection(wish());
    const files = { list: vi.fn(async () => [] as string[]), del: vi.fn(async (paths: string[]) => void paths) };
    const removing = between(() => removeGame(deps(), 'seti'));
    expect(
      await refusal(
        moveGame({ ...deps(null, files), db: async () => removing }, { id: 'seti', to: 'arriving', group: 'strat' }),
      ),
    ).toEqual([404, 'game not found']);
    expect(files.del).not.toHaveBeenCalled();
  });

  it('moves once on a double tap, both taps writing the same picture to the same path', async () => {
    await withCollection(bare());
    const { art, stored } = fakeArt();
    const taps = await Promise.all([
      settled(moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'strat' })),
      settled(moveGame(deps(art), { id: 'seti', to: 'arriving', group: 'coop' })),
    ]);
    expect(taps.filter((t) => t === 'moved')).toHaveLength(1);
    expect([...stored.keys()]).toEqual([CUT_PATH]);
    expect(await rowOf('seti')).toMatchObject({ status: 'arriving', artPath: CUT_PATH });
  });
});

describe('through the API', () => {
  let api: TestApi;
  beforeEach(() => {
    api = testApi();
  });
  afterEach(() => api.close());
  const OWNER = { cookie: OWNER_COOKIE };
  const MOVE = 'mutation Move($to: MoveTarget!) { moveGame(id: "seti", to: $to, group: "strat") { id status } }';
  const COLLECTION_Q =
    '{ games { wishlist { id } collection { id status arriving group short video image players dur } } }';

  it("tells the owner why the art couldn't be saved, with its code, and never the cause", async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new ArtFailure("the file store didn't take it", { cause: new Error('secret socket detail') });
    const art: ArtDeps = {
      deadline: () => new AbortController().signal,
      locate: async () => new URL('https://cf.geekdo-images.com/x__large/img/y=/pic1.jpg'),
      download: async () => new Uint8Array([1]),
      convert: async () => new Uint8Array([2]),
      put: () => Promise.reject(cause),
    };
    api.close();
    api = testApi((base) => ({ suggestions: { ...base.suggestions, art } }));
    await seedRows(await api.db(), {
      gameRows: [curated({ image: 'https://cf.geekdo-images.com/x__thumb/img/y=/pic1.jpg' })],
    });
    const res = await api.run(MOVE, { to: 'ARRIVING' }, OWNER);
    expect(res.status).toBe(502);
    expect(res.errors[0]).toMatchObject({
      message:
        "SETI: Search for Extraterrestrial Intelligence didn't move: its box art couldn't be saved (the file store didn't take it). Try again in a minute.",
      extensions: { code: 'BAD_GATEWAY' },
    });
    expect(JSON.stringify(res.errors)).not.toContain('secret socket detail');
    expect((await (await api.db()).select().from(games))[0].status).toBe('wanted');
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining("couldn't be saved"), cause);
    errSpy.mockRestore();
  });

  it('is the owner’s alone, changing nothing', async () => {
    await seedRows(await api.db(), { gameRows: [wish()] });
    for (const query of [MOVE, 'mutation { editGame(id: "seti", arriving: "") { id } }']) {
      for (const init of [{}, { cookie: 'better-auth.session_token=someone-else' }]) {
        const res = await api.run(query, { to: 'ARRIVING' }, init);
        expect(res.status).toBe(403);
        expect(res.errors[0]).toMatchObject({ message: 'owner sign-in required', extensions: { code: 'FORBIDDEN' } });
      }
    }
    expect((await (await api.db()).select().from(games))[0].status).toBe('wanted');
  });

  it('answers the games query after each move, the game in its place', async () => {
    await seedRows(await api.db(), { gameRows: [wish()] });
    const seen = async () =>
      (await api.run(COLLECTION_Q)).data as { games: { wishlist: unknown[]; collection: unknown[] } };
    expect((await api.run(MOVE, { to: 'ARRIVING' }, OWNER)).data).toEqual({
      moveGame: { id: 'seti', status: 'ARRIVING' },
    });
    let answer = await seen();
    expect([answer.games.wishlist.length, answer.games.collection]).toEqual([
      0,
      [expect.objectContaining({ id: 'seti', status: 'ARRIVING', group: 'strat', arriving: null })],
    ]);
    expect((await api.run(MOVE, { to: 'OWNED' }, OWNER)).data).toEqual({ moveGame: { id: 'seti', status: 'OWNED' } });
    answer = await seen();
    expect(answer.games.collection).toEqual([expect.objectContaining({ status: 'OWNED' })]);
    // A second tap is a 409 with the game's place, over HTTP too.
    const again = await api.run(MOVE, { to: 'OWNED' }, OWNER);
    expect(again.status).toBe(409);
    expect(again.errors[0]).toMatchObject({ extensions: { code: 'CONFLICT' } });
  });
});
