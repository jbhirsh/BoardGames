// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest';
import { pollBallots, pollGames, polls } from '../../api/_db/schema';
import {
  addPollGame,
  createPoll,
  readPoll,
  searchPollGames,
  setBallot,
  type PollsDeps,
  type PollView,
} from '../../api/_resolvers/polls';
import type { LookupResult, PollSearchResult } from '../../api/_lib/bgg';
import { beforeBatch } from './helpers/meanwhile';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { curated, seed } from './helpers/rows';

// Game night polls (api/_resolvers/polls.ts) through the API, on a test database.

const OWNER = { cookie: OWNER_COOKIE };
const POLL = '0123456789abcdef';
const ANON = 'anon-aaaaaaaa';
const OTHER = 'anon-bbbbbbbb';

const POLL_FIELDS =
  'id title games closesAt addedGames { key name players dur img awards { name year result } addedBy } masked ballots { name picks alias } mine { name picks alias }';
const READ = `query ($id: String!, $voterId: String) { poll(id: $id, voterId: $voterId) { ${POLL_FIELDS} } }`;
const CREATE = `mutation ($title: String!, $games: [String!]!) { createPoll(title: $title, games: $games) { ${POLL_FIELDS} } }`;
const BALLOT = `mutation ($pollId: String!, $voterId: String!, $name: String!, $picks: [String!]!) { setBallot(pollId: $pollId, voterId: $voterId, name: $name, picks: $picks) { ${POLL_FIELDS} } }`;
const ADD = `mutation ($pollId: String!, $voterId: String!, $name: String!, $bggId: Int!) { addPollGame(pollId: $pollId, voterId: $voterId, name: $name, bggId: $bggId) { ${POLL_FIELDS} } }`;
const SEARCH = 'query ($query: String!) { searchPollGames(query: $query) { id name year players dur desc img } }';

const shelf = (id: string, name: string, over = {}) => curated({ id, name, status: 'owned', source: 'owner', ...over });

const apis: TestApi[] = [];
async function api(over?: Parameters<typeof testApi>[0]): Promise<TestApi> {
  const made = testApi(over);
  apis.push(made);
  await seed(await made.db(), {
    gameRows: [
      shelf('azul', 'Azul', { bggId: 230802, players: '2–4', dur: '30–45 min' }),
      shelf('catan', 'Catan', { bggId: 13 }),
      curated({ id: 'wanted', name: 'Wanted', bggId: 999 }),
    ],
  });
  return made;
}
afterEach(async () => {
  await Promise.all(apis.splice(0).map((a) => a.close()));
});

/** A poll open at the fixed test clock (5000), with the owner's games, written straight in. */
async function openPoll(a: TestApi, over: Partial<typeof polls.$inferInsert> = {}) {
  await (
    await a.db()
  )
    .insert(polls)
    .values({ id: POLL, title: 'Game night', games: ['azul', 'catan'], closesAt: 9_999_999, ...over });
}

const found = (over = {}): LookupResult => ({
  outcome: 'found',
  details: {
    bggId: 266192,
    name: 'Wingspan',
    year: 2019,
    min: 1,
    max: 5,
    mins: 70,
    desc: 'Birds.',
    kw: [],
    img: 'https://cf.geekdo-images.com/wingspan.jpg',
    categories: [],
    mechanics: [],
    section: 'strategy',
    honours: [{ name: 'Kennerspiel des Jahres', year: 2019, result: 'Winner' }],
    ...over,
  } as never,
});

describe('createPoll', () => {
  it('is the owner’s, as JSON', async () => {
    const a = await api();
    const res = await a.run(CREATE, { title: 'T', games: ['azul'] });
    expect(res.errors[0].extensions?.code).toBe('FORBIDDEN');
    const html = await a.run(
      CREATE,
      { title: 'T', games: ['azul'] },
      { ...OWNER, contentType: 'application/x-www-form-urlencoded' },
    );
    expect(html.errors.length).toBeGreaterThan(0);
  });

  it('makes a poll closing in 7 days, with its games in order, deduped, and a cleaned title', async () => {
    const a = await api();
    const res = await a.run(CREATE, { title: '  Fri​\nnight  ', games: ['catan', 'azul', 'catan'] }, OWNER);
    expect(res.errors).toEqual([]);
    expect(res.data).toMatchObject({
      createPoll: {
        id: POLL,
        title: 'Frinight',
        games: ['catan', 'azul'],
        closesAt: 5000 + 7 * 86_400_000,
        ballots: [],
        mine: null,
        addedGames: [],
      },
    });
  });

  it('turns an empty title into "Game night"', async () => {
    const a = await api();
    const res = await a.run(CREATE, { title: ' \n ', games: ['azul'] }, OWNER);
    expect(res.data).toMatchObject({ createPoll: { title: 'Game night' } });
  });

  it('refuses no games, more than 40, a malformed slug, and a game that is not on the shelf', async () => {
    const a = await api();
    for (const games of [
      [],
      Array.from({ length: 41 }, (_, i) => `g-${i}`),
      ['Bad Id'],
      ['wanted'],
      ['azul', 'nope'],
    ]) {
      const res = await a.run(CREATE, { title: 'T', games }, OWNER);
      expect(res.errors[0].extensions?.code).toBe('BAD_REQUEST');
    }
    expect(await (await a.db()).select().from(polls)).toEqual([]);
  });

  it('fails on a colliding id rather than sending the owner to someone else’s poll', async () => {
    const a = await api();
    await openPoll(a);
    const res = await a.run(CREATE, { title: 'T', games: ['azul'] }, OWNER);
    expect(res.errors.length).toBe(1);
    expect((await (await a.db()).select().from(polls))[0].title).toBe('Game night');
  });
});

describe('poll', () => {
  it('answers one message for a malformed, missing and closed id', async () => {
    const a = await api();
    await openPoll(a, { id: 'fedcba9876543210', closesAt: 5000 });
    for (const id of ['nope', POLL, 'fedcba9876543210']) {
      const res = await a.run(READ, { id });
      expect(res.errors[0].message).toBe('This poll has closed, or the link is wrong');
      expect(res.errors[0].extensions?.code).toBe('NOT_FOUND');
    }
  });

  it('is refused as a GET, which would put the ids in a logged URL', async () => {
    const a = await api();
    await openPoll(a);
    const url = `/api/graphql?query=${encodeURIComponent(READ)}&variables=${encodeURIComponent(JSON.stringify({ id: POLL }))}`;
    const res = await a.fetch(url, { headers: { 'x-graphql-yoga-csrf': '1', accept: 'application/json' } });
    const body = (await res.json()) as { errors?: { message: string }[] };
    expect(body.errors?.[0].message).toBe('this must be sent as JSON');
  });

  it('answers everyone’s ballot but the caller’s, and the caller’s own, and never a voter id', async () => {
    const a = await api();
    await openPoll(a);
    await (await a.db()).insert(pollBallots).values([
      { pollId: POLL, anonId: ANON, name: 'Sam', picks: ['azul'] },
      { pollId: POLL, anonId: OTHER, name: 'Dana', picks: ['catan', 'azul'] },
    ]);
    const res = await a.run(READ, { id: POLL, voterId: ANON });
    expect(res.data).toMatchObject({
      poll: { ballots: [{ name: 'Dana', picks: ['catan', 'azul'] }], mine: { name: 'Sam', picks: ['azul'] } },
    });
    const raw = JSON.stringify(res.data) + JSON.stringify((await a.run(READ, { id: POLL })).data);
    expect(raw).not.toContain(ANON);
    expect(raw).not.toContain(OTHER);
    const anon = await a.run(READ, { id: POLL, voterId: 'bad id' });
    expect(anon.data).toMatchObject({ poll: { mine: null, ballots: [{ name: 'Dana' }, { name: 'Sam' }] } });
  });

  it('still reads a poll whose game was removed from the shelf, and Remove of that game still works', async () => {
    const a = await api();
    await openPoll(a);
    const removed = await a.run('mutation ($id: String!) { removeGame(id: $id) }', { id: 'azul' }, OWNER);
    expect(removed.errors).toEqual([]);
    const res = await a.run(READ, { id: POLL });
    expect(res.data).toMatchObject({ poll: { games: ['azul', 'catan'] } });
  });
});

describe('setBallot', () => {
  const vote = (a: TestApi, picks: string[], over = {}) =>
    a.run(BALLOT, { pollId: POLL, voterId: ANON, name: 'Sam', picks, ...over });

  it('sets a ballot, replaces it whole, and withdraws it with no picks', async () => {
    const a = await api();
    await openPoll(a);
    expect((await vote(a, ['azul'])).data).toMatchObject({ setBallot: { mine: { name: 'Sam', picks: ['azul'] } } });
    expect((await vote(a, ['catan', 'azul', 'catan'], { name: ' Samuel ' })).data).toMatchObject({
      setBallot: { mine: { name: 'Samuel', picks: ['catan', 'azul'] }, ballots: [] },
    });
    expect((await vote(a, [])).data).toMatchObject({ setBallot: { mine: null } });
    expect(await (await a.db()).select().from(pollBallots)).toEqual([]);
  });

  it('refuses a game that is not in the poll, a malformed pick, a bad name and a bad voter id', async () => {
    const a = await api();
    await openPoll(a);
    expect((await vote(a, ['seti'])).errors[0].message).toBe("Those games aren't in this poll");
    expect((await vote(a, ['Bad Id'])).errors[0].message).toBe('invalid picks');
    expect((await vote(a, ['azul'], { name: '<b>x' })).errors[0].extensions?.code).toBe('BAD_REQUEST');
    expect((await vote(a, ['azul'], { voterId: 'x' })).errors[0].message).toBe('invalid voterId');
    expect(await (await a.db()).select().from(pollBallots)).toEqual([]);
  });

  it('is refused on a closed or unknown poll, for a write and for a withdrawal alike', async () => {
    const a = await api();
    await openPoll(a, { closesAt: 5000 });
    expect((await vote(a, ['azul'])).errors[0].extensions?.code).toBe('NOT_FOUND');
    expect((await vote(a, [])).errors[0].extensions?.code).toBe('NOT_FOUND');
    expect((await vote(a, ['azul'], { pollId: 'fedcba9876543210' })).errors[0].extensions?.code).toBe('NOT_FOUND');
  });

  it('takes a game a friend added as a pick', async () => {
    const a = await api();
    await openPoll(a);
    await (await a.db()).insert(pollGames).values({
      pollId: POLL,
      key: 'bgg:266192',
      name: 'Wingspan',
      players: '1–5',
      dur: '70 min',
      img: null,
      awards: [],
      addedBy: 'Dana',
    });
    expect((await vote(a, ['bgg:266192', 'azul'])).data).toMatchObject({
      setBallot: { mine: { picks: ['bgg:266192', 'azul'] } },
    });
  });

  it('keeps every ballot when many browsers write at once, with no cap', async () => {
    const a = await api();
    await openPoll(a);
    const ids = Array.from({ length: 40 }, (_, i) => `anon-${String(i).padStart(8, '0')}`);
    // Half are in already, put there directly, which is quicker than a vote.
    const before = ids.splice(0, 20);
    await (
      await a.db()
    )
      .insert(pollBallots)
      .values(before.map((anonId) => ({ pollId: POLL, anonId, name: 'Early', picks: ['azul'] })));
    const results = await Promise.all(ids.map((voterId, i) => vote(a, ['azul'], { voterId, name: `Voter${i}` })));
    expect(results.every((r) => r.errors.length === 0)).toBe(true);
    expect((await (await a.db()).select().from(pollBallots)).length).toBe(40);
  });
});

describe('searchPollGames', () => {
  const hits: PollSearchResult = {
    outcome: 'found',
    hits: [
      {
        id: 266192,
        name: 'Wingspan',
        year: 2019,
        min: 1,
        max: 5,
        mins: 70,
        desc: 'Birds.',
        img: 'https://cf.geekdo-images.com/w.jpg',
      },
    ],
  };

  it('answers each hit with its photo, players, time and description', async () => {
    const search = vi.fn(() => Promise.resolve(hits));
    const a = await api((d) => ({ polls: { ...d.polls, search } }));
    const res = await a.run(SEARCH, { query: ' wingspan ' });
    expect(search).toHaveBeenCalledWith('wingspan');
    expect(res.data).toEqual({
      searchPollGames: [
        {
          id: 266192,
          name: 'Wingspan',
          year: 2019,
          players: '1–5',
          dur: '70 min',
          desc: 'Birds.',
          img: 'https://cf.geekdo-images.com/w.jpg',
        },
      ],
    });
  });

  it('answers none for no match, and says when BoardGameGeek is unavailable', async () => {
    const none = await api((d) => ({ polls: { ...d.polls, search: () => Promise.resolve({ outcome: 'no-match' }) } }));
    expect((await none.run(SEARCH, { query: 'zzzz' })).data).toEqual({ searchPollGames: [] });
    for (const outcome of ['no-token', 'refused', 'unavailable'] as const) {
      const down = await api((d) => ({ polls: { ...d.polls, search: () => Promise.resolve({ outcome } as never) } }));
      expect((await down.run(SEARCH, { query: 'wing' })).errors[0].extensions?.code).toBe('UNAVAILABLE');
    }
    const unset = await api();
    expect((await unset.run(SEARCH, { query: 'wing' })).errors[0].extensions?.code).toBe('UNAVAILABLE');
  });

  it('refuses a query under 2 or over 80 characters', async () => {
    const a = await api((d) => ({ polls: { ...d.polls, search: () => Promise.resolve(hits) } }));
    for (const query of ['a', ' ', 'x'.repeat(81)])
      expect((await a.run(SEARCH, { query })).errors[0].extensions?.code).toBe('BAD_REQUEST');
  });
});

describe('addPollGame', () => {
  const add = (a: TestApi, bggId: number, over = {}) =>
    a.run(ADD, { pollId: POLL, voterId: ANON, name: 'Dana', bggId, ...over });

  it('adds a game from what the server fetched, with its awards, and a repeat changes nothing', async () => {
    const lookupById = vi.fn(() => Promise.resolve(found()));
    const a = await api((d) => ({ polls: { ...d.polls, lookupById } }));
    await openPoll(a);
    const res = await add(a, 266192);
    expect(res.errors).toEqual([]);
    expect(res.data).toMatchObject({
      addPollGame: {
        addedGames: [
          {
            key: 'bgg:266192',
            name: 'Wingspan',
            players: '1–5',
            dur: '70 min',
            img: 'https://cf.geekdo-images.com/wingspan.jpg',
            addedBy: 'Dana',
            awards: [{ name: 'Kennerspiel des Jahres', year: 2019, result: 'Winner' }],
          },
        ],
      },
    });
    await add(a, 266192, { name: 'Sam' });
    const rows = await (await a.db()).select().from(pollGames);
    expect(rows.length).toBe(1);
    expect(rows[0].addedBy).toBe('Dana');
  });

  it('adds a game that is on the shelf as its slug, and leaves one already in the poll alone', async () => {
    const lookupById = vi.fn(() => Promise.resolve(found()));
    const a = await api((d) => ({ polls: { ...d.polls, lookupById } }));
    await openPoll(a, { games: ['azul'] });
    expect((await add(a, 13)).data).toMatchObject({ addPollGame: { addedGames: [{ key: 'catan', name: 'Catan' }] } });
    await add(a, 230802);
    const keys = (await (await a.db()).select().from(pollGames)).map((g) => g.key);
    expect(keys).toEqual(['catan']);
    expect(lookupById).not.toHaveBeenCalled();
  });

  it('treats a game on the wishlist as any other BoardGameGeek game', async () => {
    const lookupById = vi.fn(() => Promise.resolve(found({ bggId: 999, name: 'Wanted' })));
    const a = await api((d) => ({ polls: { ...d.polls, lookupById } }));
    await openPoll(a);
    expect((await add(a, 999)).data).toMatchObject({ addPollGame: { addedGames: [{ key: 'bgg:999' }] } });
  });

  it('refuses a closed poll, a bad name or id, and says when BoardGameGeek has nothing or is unavailable', async () => {
    const a = await api((d) => ({
      polls: { ...d.polls, lookupById: () => Promise.resolve({ outcome: 'unavailable' }) },
    }));
    await openPoll(a);
    expect((await add(a, 1)).errors[0].extensions?.code).toBe('UNAVAILABLE');
    expect((await add(a, 0)).errors[0].message).toBe('invalid bggId');
    expect((await add(a, 1, { name: '-' })).errors[0].extensions?.code).toBe('BAD_REQUEST');
    await (await a.db()).update(polls).set({ closesAt: 5000 });
    expect((await add(a, 1)).errors[0].extensions?.code).toBe('NOT_FOUND');
    const none = await api((d) => ({
      polls: { ...d.polls, lookupById: () => Promise.resolve({ outcome: 'no-match' }) },
    }));
    await openPoll(none);
    expect((await add(none, 1)).errors[0].extensions?.code).toBe('NOT_FOUND');
    expect(await (await a.db()).select().from(pollGames)).toEqual([]);
  });

  it('is unavailable where BoardGameGeek is not configured', async () => {
    const a = await api();
    await openPoll(a);
    expect((await add(a, 266192)).errors[0].extensions?.code).toBe('UNAVAILABLE');
  });
});

// The resolvers called as the GraphQL layer never calls them: its types (String!, Int!, [String!]!)
// refuse most of these first, so each is handed over directly.
describe('the resolvers, handed what the schema would never let through', () => {
  const CLOSED = 'This poll has closed, or the link is wrong';
  const refused = (status: number, message: string): unknown =>
    expect.objectContaining({ message, extensions: expect.objectContaining({ http: { status } }) as unknown });
  const direct = async (over: Partial<PollsDeps> = {}) => {
    const a = await api();
    return { a, deps: { ...a.deps.polls, ...over } };
  };
  const bad = (value: unknown) => value as never;

  it('reads no poll for an id that only looks like one: a number, or capitals', async () => {
    const { a, deps } = await direct();
    await openPoll(a, { id: '1234567890123456' });
    await openPoll(a, { id: '0123456789ABCDEF' });
    const lookalike = bad({ toString: () => '1234567890123456' });
    for (const id of [bad(1234567890123456), lookalike, '0123456789ABCDEF', null, undefined])
      await expect(readPoll(deps, id, null)).rejects.toEqual(refused(404, CLOSED));
    expect((await readPoll(deps, '1234567890123456', null)).id).toBe('1234567890123456');
  });

  it('answers the caller’s own ballot whichever it is, and none to a voter with no ballot', async () => {
    const { a, deps } = await direct();
    await openPoll(a);
    await (await a.db()).insert(pollBallots).values([
      { pollId: POLL, anonId: ANON, name: 'Sam', picks: ['azul'] },
      { pollId: POLL, anonId: OTHER, name: 'Dana', picks: ['catan'] },
    ]);
    const second = await readPoll(deps, POLL, OTHER);
    expect(second.mine).toEqual({ name: 'Dana', picks: ['catan'], alias: null });
    expect(second.ballots).toEqual([{ name: 'Sam', picks: ['azul'], alias: null }]);
    const stranger = await readPoll(deps, POLL, 'anon-cccccccc');
    expect(stranger.mine).toBeNull();
    expect(stranger.ballots).toEqual([
      { name: 'Dana', picks: ['catan'], alias: null },
      { name: 'Sam', picks: ['azul'], alias: null },
    ]);
  });

  it('refuses a poll without a title, and games that are not a list of shelf slugs, each with its own words', async () => {
    const { deps } = await direct();
    await expect(createPoll(deps, { title: 5, games: ['azul'] })).rejects.toEqual(refused(400, 'A poll needs a title'));
    for (const games of ['azul', null, ['azul', 'Bad Id'], ['azul', 5], [5], [null]])
      await expect(createPoll(deps, { title: 'T', games })).rejects.toEqual(
        refused(400, 'A poll is made of games from the shelf'),
      );
  });

  it('takes 40 games and refuses 41, in words that say the bound', async () => {
    const { a, deps } = await direct();
    const slugs = Array.from({ length: 41 }, (_, i) => `g-${i}`);
    await seed(await a.db(), { gameRows: slugs.map((id, i) => shelf(id, `Game ${i}`, { bggId: 1000 + i })) });
    expect((await createPoll(deps, { title: 'T', games: slugs.slice(0, 40) })).games).toEqual(slugs.slice(0, 40));
    await expect(createPoll(deps, { title: 'T', games: slugs })).rejects.toEqual(
      refused(400, 'A poll has 1 to 40 games'),
    );
    await expect(createPoll(deps, { title: 'T', games: [] })).rejects.toEqual(refused(400, 'A poll has 1 to 40 games'));
  });

  it('makes its own random id when none is given', async () => {
    const { deps } = await direct({ randomId: undefined });
    const first = await createPoll(deps, { title: 'T', games: ['azul'] });
    const second = await createPoll(deps, { title: 'T', games: ['azul'] });
    expect(first.id).toMatch(/^[0-9a-f]{16}$/);
    expect(second.id).toMatch(/^[0-9a-f]{16}$/);
    expect(second.id).not.toBe(first.id);
  });

  it('refuses a ballot or an added game for a poll id that is not one, a voter id or a name that is not text', async () => {
    const { a, deps } = await direct();
    await openPoll(a, { id: '1234567890123456' });
    const ballot = { pollId: POLL, voterId: ANON, name: 'Sam', picks: ['azul'] };
    for (const id of ['nope', bad(1234567890123456), undefined])
      await expect(setBallot(deps, { ...ballot, pollId: id })).rejects.toEqual(refused(404, CLOSED));
    for (const id of ['nope', bad(1234567890123456), undefined])
      await expect(addPollGame(deps, { pollId: id, voterId: ANON, name: 'Sam', bggId: 1 })).rejects.toEqual(
        refused(404, CLOSED),
      );
    await expect(setBallot(deps, { ...ballot, voterId: 12345678 })).rejects.toEqual(refused(400, 'invalid voterId'));
    const name = refused(400, "Use a first name: letters, numbers, spaces and . ' - (up to 30)");
    for (const bogus of [5, null, undefined, '-'])
      await expect(setBallot(deps, { ...ballot, name: bogus })).rejects.toEqual(name);
    await expect(setBallot(deps, { ...ballot, picks: 'azul' })).rejects.toEqual(refused(400, 'invalid picks'));
    expect(await (await a.db()).select().from(pollBallots)).toEqual([]);
  });

  it('refuses the write of a ballot for a poll that closed after it was read', async () => {
    const { a, deps } = await direct();
    await openPoll(a);
    const real = await a.db();
    // Closes between the ballot's reads and its write.
    const closing = beforeBatch(real, 2, () => real.update(polls).set({ closesAt: 1000 }));
    const racing: PollsDeps = { ...deps, db: () => Promise.resolve(closing), now: () => 1000 };
    await expect(setBallot(racing, { pollId: POLL, voterId: ANON, name: 'Sam', picks: ['azul'] })).rejects.toEqual(
      refused(404, CLOSED),
    );
    expect(await real.select().from(pollBallots)).toEqual([]);
  });

  it('says in its own words why a search is refused, and takes 2 to 80 characters', async () => {
    const search = vi.fn((): Promise<PollSearchResult> => Promise.resolve({ outcome: 'no-match' }));
    const { deps } = await direct({ search });
    const words = refused(400, 'Search for 2 to 80 characters');
    for (const query of [bad(5), bad(null), 'a', ' a ', '', 'x'.repeat(81)])
      await expect(searchPollGames(deps, query)).rejects.toEqual(words);
    expect(search).not.toHaveBeenCalled();
    expect(await searchPollGames(deps, 'ab')).toEqual([]);
    expect(await searchPollGames(deps, 'x'.repeat(80))).toEqual([]);
    expect(search.mock.calls).toEqual([['ab'], ['x'.repeat(80)]]);
  });

  it('tells a friend whether BoardGameGeek failed to answer or is not there to ask', async () => {
    for (const [outcome, message] of [
      ['unavailable', "BoardGameGeek didn't answer. Try again in a moment."],
      ['no-token', "Searching BoardGameGeek isn't available right now."],
      ['refused', "Searching BoardGameGeek isn't available right now."],
    ] as const) {
      const { a, deps } = await direct({
        search: () => Promise.resolve(bad({ outcome })),
        lookupById: () => Promise.resolve(bad({ outcome })),
      });
      await openPoll(a);
      await expect(searchPollGames(deps, 'wing')).rejects.toEqual(refused(503, message));
      await expect(addPollGame(deps, { pollId: POLL, voterId: ANON, name: 'Sam', bggId: 1 })).rejects.toEqual(
        refused(503, message),
      );
    }
    const { deps } = await direct();
    await expect(searchPollGames(deps, 'wing')).rejects.toEqual(
      refused(503, "Searching BoardGameGeek isn't available right now."),
    );
  });

  it('adds a game only for a whole BoardGameGeek id from 1 to 999,999,999', async () => {
    const lookupById = vi.fn((id: number) => Promise.resolve(found({ bggId: id })));
    const { a, deps } = await direct({ lookupById });
    await openPoll(a);
    const input = { pollId: POLL, voterId: ANON, name: 'Sam' };
    for (const bggId of [bad('5'), 1.5, NaN, null, undefined, 0, -3, 1_000_000_000])
      await expect(addPollGame(deps, { ...input, bggId })).rejects.toEqual(refused(400, 'invalid bggId'));
    expect(lookupById).not.toHaveBeenCalled();
    const view = await addPollGame(deps, { ...input, bggId: 999_999_999 });
    expect(view.addedGames.map((g) => g.key)).toEqual(['bgg:999999999']);
    expect(lookupById).toHaveBeenCalledWith(999_999_999);
    await addPollGame(deps, { ...input, bggId: 1 });
    expect(lookupById).toHaveBeenCalledWith(1);
  });

  it('adds a shelf game that has no players or time written as empty words, not as nothing', async () => {
    const { a, deps } = await direct();
    await seed(await a.db(), { gameRows: [shelf('plain', 'Plain', { bggId: 77, players: null, dur: null })] });
    await openPoll(a);
    const view = await addPollGame(deps, { pollId: POLL, voterId: ANON, name: 'Sam', bggId: 77 });
    expect(view.addedGames).toEqual([
      { key: 'plain', name: 'Plain', players: '', dur: '', img: null, awards: [], addedBy: 'Sam' },
    ]);
  });

  it('answers 404 for an ambiguous or unnamed game, and adds one with no honours with none', async () => {
    const none = refused(404, 'BoardGameGeek has no such game');
    for (const result of [{ outcome: 'ambiguous' }, { outcome: 'no-match' }, found({ name: '' })]) {
      const { a, deps } = await direct({ lookupById: () => Promise.resolve(bad(result)) });
      await openPoll(a);
      await expect(addPollGame(deps, { pollId: POLL, voterId: ANON, name: 'Sam', bggId: 5 })).rejects.toEqual(none);
    }
    const { a, deps } = await direct({ lookupById: () => Promise.resolve(found({ honours: undefined })) });
    await openPoll(a);
    const view = await addPollGame(deps, { pollId: POLL, voterId: ANON, name: 'Sam', bggId: 5 });
    expect(view.addedGames[0].awards).toEqual([]);
  });
});

describe('a poll with an anonymous voter', () => {
  const CAST = ['Miss Scarlett', 'Colonel Mustard', 'Mrs. White', 'Mr. Green', 'Mrs. Peacock', 'Professor Plum'];
  const id = (n: number) => `anon-voter-${String(n).padStart(2, '0')}`;
  const cast = async (a: TestApi, voterId: string, name: string, picks = ['azul']) =>
    (await a.run(BALLOT, { pollId: POLL, voterId, name, picks })).data as { setBallot: PollView };
  const seats = async (a: TestApi) => (await (await a.db()).select().from(pollBallots)).map((b) => b.seat);

  it('answers a Clue character for every other name, and the voter their own name beside theirs', async () => {
    const a = await api();
    await openPoll(a);
    const named = await cast(a, id(1), 'Sam');
    expect(named.setBallot).toMatchObject({ masked: false, mine: { name: 'Sam', alias: null } });
    const blank = (await cast(a, id(2), '')).setBallot;
    expect(blank.masked).toBe(true);
    expect(blank.mine).toMatchObject({ name: '' });
    expect(CAST).toContain(blank.mine?.alias);
    const [other] = blank.ballots;
    expect(CAST).toContain(other?.name);
    expect(other?.alias).toBe(other?.name);
    expect(other?.name).not.toBe(blank.mine?.alias);
    expect(JSON.stringify(blank)).not.toContain('Sam');
    const read = (await a.run(READ, { id: POLL, voterId: id(1) })).data as { poll: PollView };
    expect(read.poll.mine).toEqual({ name: 'Sam', picks: ['azul'], alias: other?.name });
  });

  it('shows the names again once nobody is anonymous', async () => {
    const a = await api();
    await openPoll(a);
    await cast(a, id(1), 'Sam');
    await cast(a, id(2), '');
    const after = (await cast(a, id(2), '', [])).setBallot;
    expect(after).toMatchObject({ masked: false, ballots: [{ name: 'Sam', alias: null }] });
  });

  it('keeps a voter their character, and deals six before any comes round again with a number', async () => {
    const a = await api();
    await openPoll(a);
    for (let n = 1; n <= 6; n += 1) await cast(a, id(n), n === 1 ? '' : 'Sam');
    expect((await seats(a)).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    const before = (await cast(a, id(1), '')).setBallot.mine?.alias;
    const again = (await cast(a, id(1), '', ['catan'])).setBallot.mine?.alias;
    expect(again).toBe(before);
    const seventh = (await cast(a, id(7), '')).setBallot;
    expect(CAST.map((c) => `${c} 2`)).toContain(seventh.mine?.alias);
    const shown = [...seventh.ballots.map((b) => b.name), seventh.mine?.alias];
    expect(new Set(shown).size).toBe(7);
    // The others come back in the order of their characters, not of their votes.
    const names = seventh.ballots.map((b) => b.name);
    expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y)));
  });

  it('gives a ballot from before characters the lowest seat free, in the order of its id', async () => {
    const a = await api();
    await openPoll(a);
    const db = await a.db();
    await db.insert(pollBallots).values([
      { pollId: POLL, anonId: id(9), name: 'Dana', picks: ['azul'] },
      { pollId: POLL, anonId: id(3), name: '', picks: ['azul'] },
      { pollId: POLL, anonId: id(5), name: 'Sam', picks: ['azul'], seat: 0 },
    ]);
    const read = (await a.run(READ, { id: POLL, voterId: id(3) })).data as { poll: PollView };
    expect(read.poll.mine?.alias).toBe('Colonel Mustard');
    expect(read.poll.ballots.map((b) => b.name)).toEqual(['Miss Scarlett', 'Mrs. White']);
  });
});
