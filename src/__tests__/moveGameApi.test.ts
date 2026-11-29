// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import seed from '../../data/seed.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { bggInfo, games, votes } from '../../api/_db/schema';
import { ApiError } from '../../api/_resolvers/errors';
import { listGames } from '../../api/_resolvers/games';
import { moveGame, setCollectionDetails } from '../../api/_resolvers/moves';
import { editGame, removeGame } from '../../api/_resolvers/suggestions';
import { castVote } from '../../api/_resolvers/votes';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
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
});
afterEach(() => db.close());
const deps = () => ({ db: async () => db.db, mailer: null, baseUrl: () => 'https://games.example' });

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
  await importCollection(db.db, COLLECTION);
  await seedRows(db.db, { gameRows });
}

describe('moveGame to Coming Soon ("We bought it")', () => {
  it('files the game under the chosen group, last in the collection, with what the games query needs', async () => {
    await withCollection(curated());
    expect(await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat', arriving: '  December  2 ' })).toEqual({
      id: 'seti',
      name: 'SETI: Search for Extraterrestrial Intelligence',
      status: 'arriving',
    });
    expect(await rowOf('seti')).toMatchObject({
      status: 'arriving',
      collectionGroup: 'strat',
      arriving: 'December 2',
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
      arriving: 'December 2',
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
        curated({ id: 'a', name: 'Alpha', description: '', bggId: 1, source: 'owner', video: null }),
        curated({ id: 'b', name: 'Beta', description: '  Hello there. More.', bggId: null }),
        curated({ id: 'c', name: 'Gamma', description: '', bggId: null, source: 'friend' }),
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

  it('says why when no group, an unknown one or a long due label is given', async () => {
    await withCollection(curated());
    const move = (extra: object) => moveGame(deps(), { id: 'seti', to: 'arriving', ...extra });
    const groups = 'choose a group: social, word, party, strat, coop';
    expect(await refusal(move({}))).toEqual([400, groups]);
    expect(await refusal(move({ group: null }))).toEqual([400, groups]);
    expect(await refusal(move({ group: 'two-player' }))).toEqual([400, groups]);
    expect(await refusal(move({ group: 'coop', arriving: 'x'.repeat(41) }))).toEqual([
      400,
      'the due label can be at most 40 characters',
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
    await withCollection(curated(over));
    expect(await refusal(moveGame(deps(), { id: 'seti', to: 'arriving', group: 'coop' }))).toEqual([
      409,
      `SETI: Search for Extraterrestrial Intelligence needs ${what} before it can move: edit it on the wishlist first`,
    ]);
    expect((await rowOf('seti')).status).toBe('wanted');
  });

  it('names everything it lacks at once', async () => {
    await seedRows(db.db, { gameRows: [curated({ players: null, image: null, dur: null })] });
    expect((await refusal(moveGame(deps(), { id: 'seti', to: 'arriving', group: 'coop' })))[1]).toContain(
      'needs its players and its playing time and its box art',
    );
  });

  it('moves once on a double tap, the second saying where the game is now', async () => {
    await withCollection(curated(), curated({ id: 'other', name: 'Other Game', bggId: null }));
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
    await withCollection(curated({ id: 'gone', status: 'removed' }));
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
    await withCollection(curated());
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat', arriving: 'Soon' });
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
    // Taken off the list from another tab meanwhile: the move is a 409 and the row stays as that left it.
    await removeGame(deps(), 'seti');
    const removed = await rowOf('seti');
    expect(await refusal(moveGame(deps(), { id: 'seti', to: 'owned', group: 'coop' }))).toEqual([
      409,
      'SETI: Search for Extraterrestrial Intelligence is taken off the list now',
    ]);
    expect(await rowOf('seti')).toEqual(removed);
    expect(removed).toMatchObject({ arriving: 'Soon', collectionGroup: 'strat' });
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

describe('votes', () => {
  it('stay with the game, which takes no new ones on Coming Soon', async () => {
    await withCollection(curated());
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
  it('is removed from Coming Soon or the collection, the row kept', async () => {
    await withCollection(curated());
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat' });
    await removeGame(deps(), 'seti');
    expect((await rowOf('seti')).status).toBe('removed');
    expect((await listGames(deps(), null)).collection).toHaveLength(COLLECTION.length);
    expect(await refusal(removeGame(deps(), 'seti'))).toEqual([
      409,
      'SETI: Search for Extraterrestrial Intelligence is taken off the list',
    ]);
  });

  it('removes and changes a game that came with the collection, on its way or on the shelf', async () => {
    await withCollection();
    const [a, b] = [IMPORTED_ARRIVING.id, IMPORTED_OWNED.id];
    const before = await rowOf(a);
    expect(await setCollectionDetails(deps(), { id: a, group: 'coop', arriving: 'Friday' })).toMatchObject({
      status: 'arriving',
    });
    // Only the group and due label change: its write-up, rulebooks and games inside it stay.
    expect(await rowOf(a)).toEqual({ ...before, collectionGroup: 'coop', arriving: 'Friday' });
    expect(await setCollectionDetails(deps(), { id: b, group: 'party' })).toMatchObject({ status: 'owned' });
    expect((await rowOf(b)).collectionGroup).toBe('party');
    await removeGame(deps(), a);
    await removeGame(deps(), b);
    expect([(await rowOf(a)).status, (await rowOf(b)).status]).toEqual(['removed', 'removed']);
    const listed = (await listGames(deps(), null)).collection.map((g) => g.id);
    expect([listed.includes(a), listed.includes(b), listed.length]).toEqual([false, false, COLLECTION.length - 2]);
  });

  it('is never edited as a wishlist game', async () => {
    await withCollection();
    expect((await refusal(editGame(deps(), { id: IMPORTED_ARRIVING.id, game: 'Renamed' })))[0]).toBe(409);
    expect((await refusal(editGame(deps(), { id: IMPORTED_OWNED.id, game: 'Renamed' })))[0]).toBe(409);
  });

  it('has its group and due label changed, on Coming Soon and in the collection', async () => {
    await withCollection(curated());
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat', arriving: 'Soon' });
    expect(await setCollectionDetails(deps(), { id: 'seti', group: 'coop', arriving: ' Friday ' })).toMatchObject({
      status: 'arriving',
    });
    expect(await rowOf('seti')).toMatchObject({ collectionGroup: 'coop', arriving: 'Friday' });
    await setCollectionDetails(deps(), { id: 'seti', group: 'coop' });
    expect((await rowOf('seti')).arriving).toBeNull();

    await moveGame(deps(), { id: 'seti', to: 'owned' });
    expect(await setCollectionDetails(deps(), { id: 'seti', group: 'party' })).toMatchObject({ status: 'owned' });
    expect((await rowOf('seti')).collectionGroup).toBe('party');
    expect(await refusal(setCollectionDetails(deps(), { id: 'seti', group: 'party', arriving: 'Friday' }))).toEqual([
      400,
      'SETI: Search for Extraterrestrial Intelligence is here, so it has no due label',
    ]);
  });

  it('is refused a bad group, or a game still on the wishlist', async () => {
    await withCollection(curated(), curated({ id: 'wish', name: 'Wish', bggId: null }));
    await moveGame(deps(), { id: 'seti', to: 'arriving', group: 'strat' });
    expect(await refusal(setCollectionDetails(deps(), { id: 'seti', group: 'heavy' }))).toEqual([
      400,
      'choose a group: social, word, party, strat, coop',
    ]);
    expect((await refusal(setCollectionDetails(deps(), { id: 'wish', group: 'coop' })))[0]).toBe(409);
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

  it('is the owner’s alone, changing nothing', async () => {
    await seedRows(await api.db(), { gameRows: [curated()] });
    for (const query of [MOVE, 'mutation { setCollectionDetails(id: "seti", group: "coop") { id } }']) {
      for (const init of [{}, { cookie: 'better-auth.session_token=someone-else' }]) {
        const res = await api.run(query, { to: 'ARRIVING' }, init);
        expect(res.status).toBe(403);
        expect(res.errors[0]).toMatchObject({ message: 'owner sign-in required', extensions: { code: 'FORBIDDEN' } });
      }
    }
    expect((await (await api.db()).select().from(games))[0].status).toBe('wanted');
  });

  it('answers the games query after each move, the game in its place', async () => {
    await seedRows(await api.db(), { gameRows: [curated()] });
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
