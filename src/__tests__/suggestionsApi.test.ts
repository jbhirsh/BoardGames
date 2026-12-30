// @vitest-environment node
import type { SuggestionsDeps } from '../../api/_resolvers/deps';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

// The lookup's token reports go through reportError; spied here so a test
// can see them without a Sentry client.
vi.mock('../../api/_lib/sentry.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/sentry')>()),
  reportError: vi.fn(async () => {}),
}));
// A lookup that throws is captured through Sentry: spied here, the rest real.
const sentry = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  captureException: sentry.captureException,
}));
import { eq, ne } from 'drizzle-orm';
import {
  addGame,
  decideSuggestion,
  openEmailed,
  pendingList,
  previewEmailed,
  suggestGame,
  wishlist,
} from '../../api/_resolvers/suggestions';
import { boxArtCovers, previewBggId, previewGame } from '../../api/_resolvers/lookups';
import { editGame, type EditInput } from '../../api/_resolvers/editGame';
import { listGames } from '../../api/_resolvers/games';
import { ApiError } from '../../api/_resolvers/errors';
import { bggInfo, games, ownerAwards, rulebooks, suggestions } from '../../api/_db/schema';
import { resendMailer, type Mail } from '../../api/_lib/mail';
import { reportError } from '../../api/_lib/sentry';
import { parseThing, type GameDetails, type LookupResult } from '../../api/_lib/bgg';
import { artPath, contentHash } from '../../api/_lib/blobFiles';
import { MINS_MAX, NOTE_MAX, PLAYERS_MAX, SHORT_MAX } from '../../api/_lib/limits';
import { inferGroup, inferSectionFromEdit } from '../../api/_lib/section';
import { abortReason } from './helpers/abortReason';
import { testDb, type TestDb } from './helpers/testDb';
import { curated, pendingRow, seed } from './helpers/rows';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';

type Found = Omit<GameDetails, 'categories' | 'mechanics' | 'section'> & Partial<GameDetails>;
const found = (details: Found): LookupResult => ({
  outcome: 'found',
  details: { categories: [], mechanics: [], section: 'strategy', ...details },
});

const WINGSPAN = {
  bggId: 266192,
  name: 'Wingspan',
  year: 2019,
  min: 1,
  max: 5,
  mins: 70,
  desc: 'Birds.',
  kw: ['strategy'],
  img: 'https://cf.geekdo-images.com/w.jpg',
  weight: 2.48,
  summary: 'Attract birds.',
  honours: [{ name: 'Kennerspiel des Jahres', year: 2019, result: 'Winner' }],
};

let db: TestDb;
let sent: Mail[];
beforeEach(async () => {
  db = await testDb();
  sent = [];
});
afterEach(() => db.close());

/** The services' dependencies on the test's database, with `over` changed. */
const deps = (over: Partial<SuggestionsDeps> = {}): SuggestionsDeps => ({
  db: () => Promise.resolve(db.db),
  mailer: {
    send: vi.fn((m: Mail) => {
      sent.push(m);

      return Promise.resolve();
    }),
  },
  baseUrl: () => 'https://games.example',
  lookup: null,
  now: () => 5000,
  randomId: () => 'sug-bbbbbb',
  ...over,
});

/** What a call refused with. */
async function refusal(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error('expected a refusal');
}

const rows = async () => ({
  games: await db.db.select().from(games),
  suggestions: await db.db.select().from(suggestions),
  info: await db.db.select().from(bggInfo),
});

/**
 * editGame answers only id and name, so tests check the row via the
 * wishlist.
 */
async function editedRow(d: SuggestionsDeps, input: EditInput) {
  const answer = await editGame(d, input);
  return (await wishlist(d)).find((g) => g.id === answer.id)!;
}

/** BoardGameGeek's answer with one English edition's cover. */
const oneCover = () =>
  Promise.resolve({
    outcome: 'found' as const,
    covers: [
      {
        imageId: 77,
        thumbnail: 'https://cf.geekdo-images.com/t/pic77.jpg',
        image: 'https://cf.geekdo-images.com/o/pic77.jpg',
        name: 'Skull',
        main: true,
      },
    ],
  });

describe('suggestGame', () => {
  it('stores a pending suggestion and emails the owner links that carry only its id', async () => {
    const item = await suggestGame(deps(), { game: ' Cascadia ', name: 'Sam', note: '  Calm   one ' });
    expect(item).toEqual({
      id: 'sug-bbbbbb',
      game: 'Cascadia',
      name: 'Sam',
      note: 'Calm one',
      status: 'pending',
      createdAt: 5000,
      source: 'friend',
    });
    expect((await rows()).suggestions).toMatchObject([{ id: 'sug-bbbbbb', status: 'pending', gameId: null }]);
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('Game suggestion: Cascadia (from Sam)');
    expect(sent[0].html).toContain('https://games.example/approve?id=sug-bbbbbb"');
    expect(sent[0].html).toContain('https://games.example/deny?id=sug-bbbbbb"');
    expect(sent[0].html).not.toMatch(/token/i);
    expect(sent[0].html).toContain('Sign in on the site to decide');
  });

  it("takes BoardGameGeek's spelling only when it differs in case, spacing or punctuation", async () => {
    const spelling = vi.fn((name: string) => Promise.resolve(name === 'spirit island' ? 'Spirit Island' : 'Skull'));
    expect((await suggestGame(deps({ spelling }), { game: 'spirit  island', name: 'Jess' })).game).toBe(
      'Spirit Island',
    );
    await db.db.delete(suggestions).where(ne(suggestions.id, ''));
    expect((await suggestGame(deps({ spelling }), { game: 'Skull and Roses', name: 'Robin' })).game).toBe(
      'Skull and Roses',
    );
  });

  it('keeps the name as typed when the spelling lookup finds nothing (as it answers any failure)', async () => {
    expect(
      (await suggestGame(deps({ spelling: () => Promise.resolve(null) }), { game: 'azul', name: 'Sam' })).game,
    ).toBe('azul');
  });

  it('refuses a game already on the wishlist or waiting, whatever its case and punctuation', async () => {
    await seed(db.db, { gameRows: [curated()], suggestionRows: [pendingRow()] });
    const listed = await refusal(
      suggestGame(deps(), { game: 'seti: search for extraterrestrial intelligence', name: 'Sam' }),
    );
    expect([listed.status, listed.message]).toEqual([
      409,
      'SETI: Search for Extraterrestrial Intelligence is already on the wishlist',
    ]);
    const waiting = await refusal(suggestGame(deps(), { game: 'WINGSPAN!', name: 'Sam' }));
    expect(waiting.message).toBe('Wingspan has already been suggested and is waiting for approval');
    expect(sent).toHaveLength(0);
  });

  it('refuses a game in our collection, on the shelf or on its way, and says it is ours', async () => {
    await seed(db.db, {
      gameRows: [
        curated({ id: 'catan', name: 'Catan', status: 'owned', section: null }),
        curated({ id: 'arkham', name: 'Arkham Horror: Remastered', status: 'arriving', section: null }),
        curated({ id: 'azul', name: 'Azul', status: 'wanted' }),
      ],
      suggestionRows: [pendingRow()],
    });
    const owned = await refusal(suggestGame(deps(), { game: 'CATAN', name: 'Sam' }));
    expect([owned.status, owned.message]).toEqual([409, 'Catan is already in our collection']);
    const added = await refusal(addGame(deps(), { game: 'arkham horror remastered', name: 'Jess', details: null }));
    expect(added.message).toBe('Arkham Horror: Remastered is already in our collection');
    const renamed = await refusal(editGame(deps(), { id: 'azul', game: 'Catan' }));
    expect(renamed.message).toBe('Catan is already in our collection');
    const approved = await refusal(decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', game: 'Catan' }));
    expect(approved.message).toBe('Catan is already in our collection');
    expect(sent).toHaveLength(0);
  });

  it("sends the same person's unsent suggestion of the game again under its id, so the queue holds it once", async () => {
    await seed(db.db, { suggestionRows: [pendingRow({ status: 'unsent', gameName: 'Azul' })] });
    const again = await suggestGame(deps(), { game: 'azul', name: 'alex' });
    expect(again).toMatchObject({ id: 'sug-aaaaaa', status: 'pending' });
    expect((await rows()).suggestions.map((s) => [s.id, s.status])).toEqual([['sug-aaaaaa', 'pending']]);
    expect(sent).toHaveLength(1);
  });

  it("keeps another person's unsent suggestion of the same game as theirs, beside the new one", async () => {
    await seed(db.db, {
      suggestionRows: [pendingRow({ status: 'unsent', gameName: 'Azul', name: 'Robin', note: 'Ours' })],
    });
    const again = await suggestGame(deps(), { game: 'azul', name: 'Sam', note: 'Mine' });
    expect(again).toMatchObject({ id: 'sug-bbbbbb', name: 'Sam', status: 'pending' });
    expect((await rows()).suggestions.map((s) => [s.id, s.name, s.note, s.status]).sort()).toEqual([
      ['sug-aaaaaa', 'Robin', 'Ours', 'unsent'],
      ['sug-bbbbbb', 'Sam', 'Mine', 'pending'],
    ]);
  });

  it('sends one the owner decided before the resend as a new suggestion, under a new id', async () => {
    await seed(db.db, { suggestionRows: [pendingRow({ status: 'unsent', gameName: 'Azul' })] });
    // The owner denies it from the queue while the friend's resend is on its way.
    const spelling = vi.fn(async () => {
      await db.db
        .update(suggestions)
        .set({ status: 'denied', decidedAt: 6000 })
        .where(eq(suggestions.id, 'sug-aaaaaa'));
      return null;
    });
    const again = await suggestGame(deps({ spelling }), { game: 'azul', name: 'Alex' });
    expect(again).toMatchObject({ id: 'sug-bbbbbb', status: 'pending' });
    expect((await rows()).suggestions.map((s) => [s.id, s.status]).sort()).toEqual([
      ['sug-aaaaaa', 'denied'],
      ['sug-bbbbbb', 'pending'],
    ]);
  });

  it('takes a game again once it was taken off the wishlist', async () => {
    await seed(db.db, { gameRows: [curated({ status: 'removed' })] });
    expect(
      (await suggestGame(deps(), { game: 'SETI: Search for Extraterrestrial Intelligence', name: 'Sam' })).status,
    ).toBe('pending');
  });

  it.each([
    [{ game: 'x', name: 'Sam' }, 'game must be 2–80 characters'],
    [{ game: 'Azul', name: '' }, 'name must be 1–30 letters, digits, spaces or basic punctuation'],
    [{ game: 'Azul', name: 'Sam', note: 'x'.repeat(201) }, 'note must be at most 200 characters'],
  ])('refuses %o with a 400', async (input, message) => {
    const err = await refusal(suggestGame(deps(), input));
    expect([err.status, err.message]).toEqual([400, message]);
  });

  it('answers 503 without email configured, storing nothing', async () => {
    expect((await refusal(suggestGame(deps({ mailer: null }), { game: 'Azul', name: 'Sam' }))).status).toBe(503);
    expect((await rows()).suggestions).toEqual([]);
  });

  it('escapes suggester text in the email', async () => {
    await suggestGame(deps(), { game: 'Tak <3', name: 'Sam', note: '<img src=x>' });
    expect(sent[0].html).toContain('Tak &lt;3');
    expect(sent[0].html).toContain('&lt;img src=x&gt;');
    expect(sent[0].html).not.toContain('<img src=x>');
  });

  it('marks it unsent when Resend hangs, rather than waiting out the function', async () => {
    vi.stubEnv('RESEND_API_KEY', 're_test');
    vi.stubEnv('SUGGESTIONS_TO', 'owner@example.com');
    try {
      // Answers only by failing once the mailer's timeout aborts it.
      const hanging = vi.fn(
        (_url: string | URL | Request, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(abortReason(init.signal) as Error));
          }),
      );
      await expect(
        suggestGame(deps({ mailer: resendMailer(hanging, 10) }), { game: 'Azul', name: 'Sam' }),
      ).rejects.toThrow();
      expect(hanging).toHaveBeenCalledTimes(1);
      expect((await rows()).suggestions).toMatchObject([{ id: 'sug-bbbbbb', status: 'unsent' }]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('marks a suggestion whose email failed unsent, so the friend can try again, unless it was decided meanwhile', async () => {
    const mailer = {
      send: vi.fn(() => {
        return Promise.reject(new Error('resend down'));
      }),
    };
    await expect(suggestGame(deps({ mailer }), { game: 'Azul', name: 'Sam' })).rejects.toThrow('resend down');
    expect((await rows()).suggestions[0].status).toBe('unsent');
    expect((await suggestGame(deps({ randomId: () => 'sug-cccccc' }), { game: 'Azul', name: 'Sam' })).status).toBe(
      'pending',
    );

    await db.db.delete(suggestions).where(ne(suggestions.id, ''));
    const racing = {
      send: vi.fn(async () => {
        await db.db
          .update(suggestions)
          .set({ status: 'denied', decidedAt: 6000 })
          .where(eq(suggestions.id, 'sug-bbbbbb'));
        throw new Error('resend down');
      }),
    };
    await expect(suggestGame(deps({ mailer: racing }), { game: 'Azul', name: 'Sam' })).rejects.toThrow();
    expect((await rows()).suggestions[0].status).toBe('denied');
  });
});

describe('decideSuggestion', () => {
  beforeEach(() => seed(db.db, { suggestionRows: [pendingRow()] }));

  it("approves a suggestion onto the wishlist, filed by BGG's section, keeping what BGG says", async () => {
    const lookup = vi.fn(() => Promise.resolve(found({ ...WINGSPAN, section: 'coop' })));
    const decided = await decideSuggestion(deps({ lookup }), { id: 'sug-aaaaaa', decision: 'approve' });
    expect(decided).toMatchObject({ item: { status: 'approved', decidedAt: 5000 }, lookup: 'found' });
    const {
      games: [game],
      suggestions: [s],
      info,
    } = await rows();
    expect(game).toMatchObject({
      id: 'wingspan',
      name: 'Wingspan',
      status: 'wanted',
      source: 'friend',
      suggestedBy: 'Alex',
      players: '1–5',
      dur: '70 min',
      section: 'coop',
      bggId: 266192,
      image: 'https://cf.geekdo-images.com/w.jpg',
    });
    expect(s.gameId).toBe('wingspan');
    expect(info).toEqual([
      {
        bggId: 266192,
        name: 'Wingspan',
        summary: 'Attract birds.',
        honours: WINGSPAN.honours,
        weight: 2.48,
        honoursFrom: null,
        fetchedAt: 5000,
      },
    ]);
  });

  it('approves with no details when BGG finds nothing, saying how the lookup went', async () => {
    const decided = await decideSuggestion(deps({ lookup: () => Promise.resolve({ outcome: 'no-match' }) }), {
      id: 'sug-aaaaaa',
      decision: 'approve',
    });
    expect(decided.lookup).toBe('no-match');
    const {
      games: [game],
      info,
    } = await rows();
    expect(game).toMatchObject({
      players: null,
      minPlayers: 1,
      maxPlayers: 99,
      minutes: 0,
      section: null,
      bggId: null,
    });
    expect(info).toEqual([]);
  });

  it("uses the details the owner previewed instead of looking up, asking BGG's site for the summary", async () => {
    const lookup = vi.fn(() => Promise.resolve(found(WINGSPAN)));
    const item = vi.fn(() => Promise.resolve({ summary: 'Attract birds.', honours: [] }));
    const { bggId, year, min, max, mins, desc, kw, img } = WINGSPAN;
    await decideSuggestion(deps({ lookup, item }), {
      id: 'sug-aaaaaa',
      decision: 'approve',
      game: 'Wingspan',
      details: { bggId, year, min, max, mins, desc, kw, img, section: 'heavy' },
    });
    expect(lookup).not.toHaveBeenCalled();
    expect(item).toHaveBeenCalledWith(266192);
    const {
      games: [game],
      info,
    } = await rows();
    expect(game.section).toBe('heavy');
    expect(info[0]).toMatchObject({ summary: 'Attract birds.', weight: null, fetchedAt: 5000 });
  });

  it("keeps BGG's spelling of a stored id when an add's previewed details bring no answer from BGG", async () => {
    await db.db.insert(bggInfo).values({ bggId: 266192, name: 'Wingspan', honours: [], fetchedAt: 1 });
    const { bggId, min, max, mins, desc, kw } = WINGSPAN;
    await addGame(deps({ item: () => Promise.resolve(null) }), {
      game: 'wingspan!',
      name: 'Jess',
      details: { bggId, min, max, mins, desc, kw },
    });
    expect((await rows()).info).toMatchObject([{ bggId: 266192, name: 'Wingspan', fetchedAt: 1 }]);
  });

  it("keeps a previewed weight, and BGG's name and extras cut to the table's bounds rather than refusing the game", async () => {
    const item = vi.fn(() =>
      Promise.resolve({
        name: 'Wingspan (BGG)',
        summary: 'x'.repeat(350),
        honours: [
          ...Array.from({ length: 205 }, (_, i) => ({ name: `Award ${i}`, year: 2000, result: 'Winner' })),
          { name: '', year: 2001, result: 'Nominee' },
        ],
      }),
    );
    const { bggId, min, max, mins, desc, kw } = WINGSPAN;
    await decideSuggestion(deps({ item }), {
      id: 'sug-aaaaaa',
      decision: 'approve',
      details: { bggId, min, max, mins, desc, kw, weight: 2.48 },
    });
    const [info] = (await rows()).info;
    expect(info).toMatchObject({ name: 'Wingspan (BGG)', weight: 2.48 });
    expect(info.summary).toHaveLength(300);
    expect(info.honours).toHaveLength(200);
    const heavy = await refusal(addGame(deps(), { game: 'Azul', name: 'Jess', details: { weight: 9 } }));
    expect([heavy.status, heavy.message]).toEqual([400, 'weight must be from 1 to 5']);
  });

  it('approves without details when the owner sends null, and denies with no lookup', async () => {
    const lookup = vi.fn(() => Promise.resolve(found(WINGSPAN)));
    await decideSuggestion(deps({ lookup }), { id: 'sug-aaaaaa', decision: 'approve', details: null });
    expect(lookup).not.toHaveBeenCalled();
    await seed(db.db, { suggestionRows: [pendingRow({ id: 'sug-dddddd', gameName: 'Azul' })] });
    expect((await decideSuggestion(deps({ lookup }), { id: 'sug-dddddd', decision: 'deny' })).item?.status).toBe(
      'denied',
    );
    expect(lookup).not.toHaveBeenCalled();
    expect((await rows()).games).toHaveLength(1);
  });

  it('decides an unsent suggestion as a pending one', async () => {
    await db.db.update(suggestions).set({ status: 'unsent' }).where(eq(suggestions.id, 'sug-aaaaaa'));
    expect((await decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'deny' })).item?.status).toBe('denied');
  });

  it('refuses one already decided with a 409 naming what it became, changing nothing', async () => {
    await decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'deny' });
    const err = await refusal(decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve' }));
    expect([err.status, err.message, err.extensions]).toMatchObject([
      409,
      'Wingspan was already denied',
      { code: 'ALREADY_DECIDED', status: 'denied' },
    ]);
    expect((await rows()).games).toEqual([]);
  });

  it('decides once when two decisions race, the other refused with what it became', async () => {
    const results = await Promise.allSettled([
      decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', details: null }),
      decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'deny' }),
    ]);
    const settled = results.map((r) => r.status);
    expect(settled.sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { extensions: { code: 'ALREADY_DECIDED' } },
    });
    const { games: g, suggestions: s } = await rows();
    expect(g.length).toBe(s[0].status === 'approved' ? 1 : 0);
  });

  it('refuses a rename onto a game already listed, and a malformed rename or details', async () => {
    await seed(db.db, { gameRows: [curated()] });
    const dup = await refusal(
      decideSuggestion(deps(), {
        id: 'sug-aaaaaa',
        decision: 'approve',
        game: 'seti search for extraterrestrial intelligence',
      }),
    );
    expect([dup.status, dup.message]).toEqual([
      409,
      'SETI: Search for Extraterrestrial Intelligence is already on the list',
    ]);
    expect((await refusal(decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', game: 'x' }))).status).toBe(
      400,
    );
    for (const details of [{ min: 0 }, { img: 'https://example.com/x.jpg' }, { section: 'suggested' }, []]) {
      expect((await refusal(decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', details }))).status).toBe(
        400,
      );
    }
    expect((await rows()).suggestions[0].status).toBe('pending');
  });

  it('answers a malformed id with a 400 and a missing one with a 404', async () => {
    expect((await refusal(decideSuggestion(deps(), { id: 'seti', decision: 'deny' }))).status).toBe(400);
    expect((await refusal(decideSuggestion(deps(), { id: 'sug-zzzzzz', decision: 'deny' }))).status).toBe(404);
  });
});

describe('the emailed pages', () => {
  beforeEach(() => seed(db.db, { suggestionRows: [pendingRow({ note: 'So good' })] }));

  it('read a suggestion, and say why a link is no good', async () => {
    expect(await openEmailed(deps(), 'sug-aaaaaa')).toMatchObject({
      game: 'Wingspan',
      note: 'So good',
      status: 'pending',
    });
    expect((await refusal(openEmailed(deps(), 'Robert'))).message).toBe(
      'This link is incomplete or mistyped. Open it again from the email.',
    );
    expect((await refusal(openEmailed(deps(), 'sug-zzzzzz'))).message).toBe(
      'There is no suggestion behind this link any more.',
    );
  });

  it('preview the friend’s name or a corrected one, and nothing once decided', async () => {
    const lookup = vi.fn((name: string) =>
      Promise.resolve(name === 'Wingspan' ? found(WINGSPAN) : { outcome: 'no-match' as const }),
    );
    const item = await openEmailed(deps(), 'sug-aaaaaa');
    expect(await previewEmailed(deps({ lookup }), item, undefined)).toEqual(found(WINGSPAN));
    expect(await previewEmailed(deps({ lookup }), item, '  Wingspan  ')).toEqual(found(WINGSPAN));
    expect((await refusal(previewEmailed(deps({ lookup }), item, 'x'))).extensions).toMatchObject({ code: 'BAD_NAME' });
    expect(await previewEmailed(deps({ lookup }), { ...item, status: 'approved' }, undefined)).toBeNull();
    expect(await previewEmailed(deps(), item, undefined)).toBeNull();
  });

  it('previews an emailed link with a null correction as the friend’s own name', async () => {
    const lookup = vi.fn((): Promise<LookupResult> => Promise.resolve({ outcome: 'no-match' }));
    const item = await openEmailed(deps(), 'sug-aaaaaa');
    expect(await previewEmailed(deps({ lookup }), item, null)).toEqual({ outcome: 'no-match' });
    expect(lookup).toHaveBeenCalledWith('Wingspan');
  });
});

describe('pendingList', () => {
  it('lists what waits, unsent included, newest first', async () => {
    await seed(db.db, {
      suggestionRows: [
        pendingRow(),
        pendingRow({ id: 'sug-cccccc', gameName: 'Azul', status: 'unsent', createdAt: 3000 }),
        pendingRow({ id: 'sug-dddddd', gameName: 'Root', status: 'denied', createdAt: 4000, decidedAt: 4500 }),
      ],
    });
    expect((await pendingList(deps())).map((s) => s.game)).toEqual(['Azul', 'Wingspan']);
  });
});

describe('addGame', () => {
  it("puts the owner's game straight on the wishlist, looked up, and refuses one already there", async () => {
    const lookup = vi.fn(() => Promise.resolve(found({ ...WINGSPAN, section: 'strategy' })));
    const added = await addGame(deps({ lookup }), { game: 'Wingspan', name: 'Jess', note: 'Ours' });
    expect(added).toMatchObject({ item: { id: 'sug-bbbbbb', status: 'approved', source: 'owner' }, lookup: 'found' });
    const {
      games: [game],
      suggestions: [s],
    } = await rows();
    expect(game).toMatchObject({
      id: 'wingspan',
      source: 'owner',
      suggestedBy: null,
      section: 'strategy',
      createdAt: 5000,
    });
    expect(s).toMatchObject({ gameId: 'wingspan', note: 'Ours' });
    const dup = await refusal(
      addGame(deps({ lookup, randomId: () => 'sug-cccccc' }), { game: 'WINGSPAN', name: 'Jess' }),
    );
    expect([dup.status, dup.message]).toEqual([409, 'Wingspan is already on the list']);
  });

  it('adds with the previewed details, or none, without a lookup', async () => {
    const lookup = vi.fn(() => Promise.resolve(found(WINGSPAN)));
    await addGame(deps({ lookup }), { game: 'Azul', name: 'Jess', details: null });
    expect(lookup).not.toHaveBeenCalled();
    expect((await rows()).games[0]).toMatchObject({ name: 'Azul', bggId: null, section: null });
  });

  it('adds what a preview answered for a BGG entry past the bounds (999 players, 720 minutes, a soft hyphen)', async () => {
    const crowd = parseThing(
      '<items><item type="boardgame" id="7"><name type="primary" value="Crowd"/><description>Every&#173;one plays.</description><minplayers value="3"/><maxplayers value="999"/><playingtime value="720"/></item></items>',
    )!;
    const previewed = await previewGame(deps({ lookup: () => Promise.resolve(found(crowd)) }), 'Crowd');
    // Sent back as the client sends it: through JSON, as the add's details.
    const { details } = JSON.parse(JSON.stringify(previewed)) as { details: Record<string, unknown> };
    delete details.name;
    await addGame(deps({ item: () => Promise.resolve(null) }), { game: 'Crowd', name: 'Jess', details });
    expect((await rows()).games[0]).toMatchObject({
      bggId: 7,
      minPlayers: 3,
      maxPlayers: PLAYERS_MAX,
      minutes: MINS_MAX,
      description: 'Everyone plays.',
    });
  });

  it("holds previewed details to an edit's rules and stores nothing when they fail", async () => {
    const { bggId, year, min, max, mins, desc, kw, img } = WINGSPAN;
    const PREVIEWED = { bggId, year, min, max, mins, desc, kw, img };
    for (const [details, message] of [
      ['nope', 'details must be an object'],
      [[PREVIEWED], 'details must be an object'],
      [{ ...PREVIEWED, min: 5, max: 2 }, 'players must be whole numbers from 1 to 99, min at most max'],
      [{ ...PREVIEWED, kw: ['not-a-real-keyword'] }, 'keywords must be a short list of keyword ids'],
      [{ ...PREVIEWED, bggId: 0 }, 'bggId must be a positive whole number'],
      [{ ...PREVIEWED, bggId: '266192' }, 'bggId must be a positive whole number'],
      [{ ...PREVIEWED, year: 2019.5 }, 'year must be a whole number'],
      [{ ...PREVIEWED, year: 10_000 }, 'year must be a whole number'],
      [{ ...PREVIEWED, img: 'http://insecure.example/x.jpg' }, 'img must be a BoardGameGeek image URL'],
      [
        { ...PREVIEWED, img: `https://cf.geekdo-images.com/${'x'.repeat(500)}` },
        'img must be a BoardGameGeek image URL',
      ],
      [{ ...PREVIEWED, img: 42 }, 'img must be a BoardGameGeek image URL'],
      // Box art comes from BGG's image CDN only, never another https host.
      [{ ...PREVIEWED, img: 'https://evil.example/x.jpg' }, 'img must be a BoardGameGeek image URL'],
      [
        { ...PREVIEWED, img: 'https://cf.geekdo-images.com.evil.example/x.jpg' },
        'img must be a BoardGameGeek image URL',
      ],
    ] as const) {
      const err = await refusal(addGame(deps(), { game: 'Wingspan', name: 'Jess', details }));
      expect([err.status, err.message], JSON.stringify(details).slice(0, 80)).toEqual([400, message]);
      expect(await rows()).toMatchObject({ games: [], suggestions: [] });
    }
  });

  it.each([
    [{ game: 'x', name: 'Jess' }, 400],
    [{ game: 'Azul', name: '!' }, 400],
    [{ game: 'Azul', name: 'Jess', note: '\u0007' }, 400],
    [{ game: 'Azul', name: 'Jess', details: { kw: ['nope'] } }, 400],
  ])('refuses %o', async (input, status) => {
    expect((await refusal(addGame(deps(), input))).status).toBe(status);
  });
});

describe('editGame', () => {
  beforeEach(() => seed(db.db, { gameRows: [curated(), curated({ id: 'azul', name: 'Azul', bggId: 230802 })] }));

  it('reads an hours label as its short end in minutes, and says the new time in hours (#456)', async () => {
    await seed(db.db, { gameRows: [curated({ id: 'long', name: 'Long', bggId: 1, dur: '1–8 hrs', minutes: 480 })] });
    expect(await editedRow(deps(), { id: 'long', details: { mins: 300 } })).toMatchObject({
      minutes: 300,
      dur: '1–5 hrs',
    });
  });

  it('reads the short end of a stored label whole, decimals and "hr" included', async () => {
    let n = 0;
    const edit = async (dur: string, minutes: number, mins: number) => {
      const id = `long-${++n}`;
      await seed(db.db, { gameRows: [curated({ id, name: `Long ${n}`, bggId: 100 + n, dur, minutes })] });
      return editedRow(deps(), { id, details: { mins } });
    };
    expect(await edit('1.55–2 hrs', 120, 150)).toMatchObject({ minutes: 150, dur: '93–150 min' });
    expect(await edit('1–2.55 hrs', 153, 200)).toMatchObject({ minutes: 200, dur: '60–200 min' });
    expect(await edit('1.5–2.5 hrs', 150, 180)).toMatchObject({ minutes: 180, dur: '1.5–3 hrs' });
    expect(await edit('1–2 hr', 120, 180)).toMatchObject({ minutes: 180, dur: '1–3 hrs' });
  });

  it('keeps an hours label when the sheet sends the times it was opened with', async () => {
    await seed(db.db, { gameRows: [curated({ id: 'long', name: 'Long', bggId: 1, dur: '1–8 hrs', minutes: 480 })] });
    expect(
      await editedRow(deps(), { id: 'long', details: { from: 60, mins: 480, short: 'A new line' } }),
    ).toMatchObject({
      minutes: 480,
      dur: '1–8 hrs',
    });
  });

  it('keeps a playing time range with its label, and the short end under the long one (#456)', async () => {
    expect(await editedRow(deps(), { id: 'seti', details: { from: 30, mins: 45 } })).toMatchObject({
      minutes: 45,
      dur: '30–45 min',
    });
    // Left out, the short end stays; a single time follows the long end.
    expect(await editedRow(deps(), { id: 'seti', details: { mins: 60 } })).toMatchObject({ dur: '30–60 min' });
    expect(await editedRow(deps(), { id: 'azul', details: { mins: 20 } })).toMatchObject({ minutes: 20 });
    expect(await editedRow(deps(), { id: 'seti', details: { from: 60, mins: 60 } })).toMatchObject({ dur: '1 hr' });
    const err = await refusal(editGame(deps(), { id: 'seti', details: { from: 90, mins: 60 } }));
    expect([err.status, err.message]).toEqual([400, 'the shortest time can be at most the longest']);
  });

  it('files the game by what the owner sees, not by a section she picks, and saves the line as written (#456)', async () => {
    expect(await editedRow(deps(), { id: 'seti', details: { kw: ['cooperative'] } })).toMatchObject({
      section: 'coop',
    });
    // Naming a type still holds, as before.
    expect(await editedRow(deps(), { id: 'seti', details: { type: 'heavy', kw: ['party'] } })).toMatchObject({
      section: 'heavy',
    });
    expect(await editedRow(deps(), { id: 'seti', details: { short: ' Listen   up. ' } })).toMatchObject({
      short: 'Listen up.',
      bggSummary: false,
    });
    expect((await refusal(editGame(deps(), { id: 'seti', details: { short: 'x'.repeat(161) } }))).status).toBe(400);
  });

  it('edits a game that was written into the site, keeping what the edit leaves out', async () => {
    const edited = await editedRow(deps(), {
      id: 'seti',
      game: 'SETI',
      details: { min: 2, desc: 'Search\n the   stars.', kw: ['strategy', 'thematic'], type: 'strategy' },
    });
    expect(edited).toMatchObject({
      name: 'SETI',
      minPlayers: 2,
      maxPlayers: 4,
      players: '2–4',
      minutes: 160,
      dur: '40–160 min',
      description: 'Search the stars.',
      keywords: ['strategy', 'thematic'],
      section: 'strategy',
      note: '',
    });
  });

  it('edits the note of the suggestion a game came from, and refuses one for a written entry', async () => {
    await seed(db.db, { suggestionRows: [pendingRow({ note: 'Old' })] });
    await decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', details: null });
    expect(await editedRow(deps(), { id: 'wingspan', note: '  Calm   one ' })).toMatchObject({ note: 'Calm one' });
    expect((await editedRow(deps(), { id: 'wingspan', note: '' })).note).toBe('');
    for (const [input, message] of [
      [{ id: 'seti', note: 'Hers' }, 'only a game suggested on the site has a note'],
      [{ id: 'wingspan', note: null }, `note must be at most ${NOTE_MAX} characters`],
      [{ id: 'wingspan', note: 'x'.repeat(NOTE_MAX + 1) }, `note must be at most ${NOTE_MAX} characters`],
    ] as const) {
      const err = await refusal(editGame(deps(), input));
      expect([err.status, err.message]).toEqual([400, message]);
    }
  });

  it('files a game under "Suggested by friends" with type null', async () => {
    expect((await editedRow(deps(), { id: 'seti', details: { type: null } })).section).toBeNull();
  });

  it.each([
    [{ id: 'seti' }, 400, 'nothing to change'],
    [{ id: 'seti', details: { min: 5, max: 2 } }, 400, 'players must be whole numbers from 1 to 99, min at most max'],
    [{ id: 'seti', details: { mins: 601 } }, 400, 'minutes must be a whole number from 0 to 600'],
    [{ id: 'seti', details: { type: 'suggested' } }, 400, 'unknown wishlist type'],
    [{ id: 'seti', details: 'x' }, 400, 'details must be an object'],
    [{ id: 'seti', game: 'azul' }, 409, 'Azul is already on the list'],
    [{ id: 'Nope!' }, 400, 'invalid id'],
    [{ id: 'nope' }, 404, 'game not found'],
  ])('refuses %o', async (input, status, message) => {
    const err = await refusal(editGame(deps(), input));
    expect([err.status, err.message]).toEqual([status, message]);
  });
});

describe('editGame, moving a game to another BoardGameGeek entry', () => {
  const CONTAINER = {
    bggId: 453740,
    name: 'Container',
    year: 2026,
    min: 3,
    max: 5,
    mins: 90,
    desc: 'Ports and ships.',
    kw: ['strategy'],
    img: 'https://cf.geekdo-images.com/c.jpg',
    weight: 3.1,
    summary: 'Run the shipping port.',
    honours: [{ name: 'Golden Geek Best Strategy Game', year: 2026, result: 'Nominee' }],
  };
  const lookupById = (result: LookupResult = found(CONTAINER)) =>
    vi.fn<(bggId: number) => Promise<LookupResult>>(() => Promise.resolve(result));
  beforeEach(() => seed(db.db, { gameRows: [curated({ keywords: ['party'], section: 'party' })] }));

  const stored = async () => (await db.db.select().from(games).where(eq(games.id, 'seti')))[0];

  it("replaces the players, time, description, art and year with the entry's, keeping the keywords and section", async () => {
    const lookup = lookupById();
    const edited = await editedRow(deps({ lookupById: lookup }), { id: 'seti', details: { bgg: '453740' } });
    expect(lookup).toHaveBeenCalledWith(453740);
    expect(edited).toMatchObject({
      bggId: 453740,
      year: 2026,
      image: 'https://cf.geekdo-images.com/c.jpg',
      minPlayers: 3,
      maxPlayers: 5,
      players: '3–5',
      minutes: 90,
      dur: '1.5 hrs',
      description: 'Ports and ships.',
      keywords: ['party'],
      section: 'party',
    });
  });

  it("stores the entry's weight and honours at once, so the card shows them", async () => {
    await editedRow(deps({ lookupById: lookupById() }), { id: 'seti', details: { bgg: '453740' } });
    expect((await rows()).info).toMatchObject([
      {
        bggId: 453740,
        name: 'Container',
        summary: 'Run the shipping port.',
        weight: 3.1,
        honours: [{ name: 'Golden Geek Best Strategy Game', year: 2026, result: 'Nominee' }],
        fetchedAt: 5000,
      },
    ]);
  });

  it('stores an empty row for the next refresh when BGG gave no honours', async () => {
    const bare = Object.fromEntries(
      Object.entries(CONTAINER).filter(([key]) => key !== 'honours' && key !== 'summary'),
    ) as unknown as Found;
    await editedRow(deps({ lookupById: lookupById(found(bare)) }), { id: 'seti', details: { bgg: '453740' } });
    expect((await rows()).info).toMatchObject([{ bggId: 453740, honours: [], weight: 3.1, fetchedAt: 0 }]);
  });

  it('reads a boardgamegeek.com game link as its id', async () => {
    const lookup = lookupById();
    await editedRow(deps({ lookupById: lookup }), {
      id: 'seti',
      details: { bgg: 'https://boardgamegeek.com/boardgame/453740/container' },
    });
    expect(lookup).toHaveBeenCalledWith(453740);
  });

  it("takes BGG's players, time and description when the edit leaves them as stored, and keeps what the owner changed", async () => {
    const edited = await editedRow(deps({ lookupById: lookupById() }), {
      id: 'seti',
      details: { bgg: '453740', min: 1, max: 4, mins: 160, desc: 'Search the stars.', kw: ['party'] },
    });
    // Sent as the form prefills them, equal to what is stored: BGG's replace them.
    expect(edited).toMatchObject({ minPlayers: 3, maxPlayers: 5, minutes: 90, description: 'Ports and ships.' });
    const mine = await editedRow(deps({ lookupById: lookupById() }), {
      id: 'seti',
      details: { bgg: '453740', min: 2, max: 4, mins: 45, desc: 'My words.' },
    });
    expect(mine).toMatchObject({
      bggId: 453740,
      minPlayers: 2,
      maxPlayers: 4,
      players: '2–4',
      minutes: 45,
      description: 'My words.',
    });
  });

  it('keeps the picture and blanks the year when the new entry has neither', async () => {
    const bare = Object.fromEntries(
      Object.entries(CONTAINER).filter(([key]) => key !== 'img' && key !== 'year'),
    ) as unknown as Found;
    const edited = await editedRow(deps({ lookupById: lookupById(found(bare)) }), {
      id: 'seti',
      details: { bgg: '453740' },
    });
    expect(edited).toMatchObject({ bggId: 453740, image: '/images/wishlist/seti.jpg', year: null });
  });

  it('counts a stored description with stray whitespace as unchanged when the form sends it back', async () => {
    await db.db.update(games).set({ description: '  Search   the stars. ' }).where(eq(games.id, 'seti'));
    const edited = await editedRow(deps({ lookupById: lookupById() }), {
      id: 'seti',
      details: { bgg: '453740', desc: 'Search the stars.' },
    });
    expect(edited.description).toBe('Ports and ships.');
  });

  it('does not ask BGG when the id is the one the game already has', async () => {
    const lookup = lookupById();
    const edited = await editedRow(deps({ lookupById: lookup }), { id: 'seti', details: { bgg: '418059', mins: 30 } });
    expect(lookup).not.toHaveBeenCalled();
    expect(edited).toMatchObject({ bggId: 418059, minutes: 30, image: '/images/wishlist/seti.jpg' });
    expect((await rows()).info).toEqual([]);
  });

  it.each([
    [
      'a value that is no id or game link',
      { bgg: 'container' },
      found(CONTAINER),
      400,
      'paste a BoardGameGeek game link',
    ],
    ['a zero id', { bgg: '0' }, found(CONTAINER), 400, 'paste a BoardGameGeek game link'],
    [
      'an id BGG does not have',
      { bgg: '999999999' },
      { outcome: 'no-match' },
      404,
      'BoardGameGeek has no game with id 999999999',
    ],
    ['BGG not answering', { bgg: '453740' }, { outcome: 'unavailable' }, 502, "BoardGameGeek didn't answer for 453740"],
    ['a missing token', { bgg: '453740' }, { outcome: 'no-token' }, 502, "BoardGameGeek didn't answer for 453740"],
    [
      'a refused token',
      { bgg: '453740' },
      { outcome: 'refused', status: 401 },
      502,
      "BoardGameGeek didn't answer for 453740",
    ],
  ] as const)('refuses %s and changes nothing', async (_what, details, result, status, message) => {
    const before = await stored();
    const err = await refusal(
      editGame(deps({ lookupById: lookupById(result) }), { id: 'seti', details: { ...details, mins: 30 } }),
    );
    expect([err.status, err.message]).toEqual([status, expect.stringContaining(message)]);
    expect(await stored()).toEqual(before);
    expect((await rows()).info).toEqual([]);
  });

  it('answers 502 too when the lookup throws, or none is configured', async () => {
    const throwing = vi.fn(() => {
      return Promise.reject(new Error('boom'));
    });
    expect(
      (await refusal(editGame(deps({ lookupById: throwing }), { id: 'seti', details: { bgg: '453740' } }))).status,
    ).toBe(502);
    expect(
      (await refusal(editGame(deps({ lookupById: null }), { id: 'seti', details: { bgg: '453740' } }))).status,
    ).toBe(502);
  });
});

describe('previewBggId', () => {
  it('shows the game an id or link names, storing nothing', async () => {
    const lookupById = vi.fn<(bggId: number) => Promise<LookupResult>>(() => Promise.resolve(found(WINGSPAN)));
    const r = await previewBggId(deps({ lookupById }), 'https://boardgamegeek.com/boardgame/266192/wingspan');
    expect(r.outcome === 'found' && r.details.name).toBe('Wingspan');
    expect(lookupById).toHaveBeenCalledWith(266192);
    expect(await rows()).toEqual({ games: [], suggestions: [], info: [] });
  });

  it('looks a pasted /rpg/ or /rpgitem/ link up as a role-playing game', async () => {
    const lookupById = vi.fn<(bggId: number, rpg?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found({ ...WINGSPAN, rpg: true })),
    );
    const r = await previewBggId(deps({ lookupById }), 'https://boardgamegeek.com/rpgitem/472442/starter-set');
    expect(r.outcome).toBe('found');
    expect(lookupById).toHaveBeenCalledWith(472442, true);
  });

  it('offers the items of a pasted /rpg/ line, and the games a similar name finds', async () => {
    const lookupFamily = vi.fn<(id: number) => Promise<LookupResult>>(() =>
      Promise.resolve(found({ ...WINGSPAN, rpg: true })),
    );
    const r = await previewBggId(deps({ lookupFamily }), 'https://boardgamegeek.com/rpg/118267/dungeon-crawler');
    expect(r.outcome).toBe('found');
    expect(lookupFamily).toHaveBeenCalledWith(118267);
    expect(await previewBggId(deps({ lookupFamily: null }), 'https://boardgamegeek.com/rpg/118267')).toEqual({
      outcome: 'unavailable',
    });
    const lookup = vi.fn<(name: string, similar?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found(WINGSPAN)),
    );
    await previewGame(deps({ lookup }), 'Dungeon Crawler Carl Role Playing Game');
    expect(lookup).toHaveBeenCalledWith('Dungeon Crawler Carl Role Playing Game', true);
  });

  it('asks for an item of a pasted /rpg/ line when saving an edit', async () => {
    await seed(db.db, { gameRows: [curated({ bggId: 7 })] });
    const error = await refusal(
      editGame(deps({ lookupById: () => Promise.resolve(found(WINGSPAN)) }), {
        id: 'seti',
        details: { bgg: 'https://boardgamegeek.com/rpg/118267/x' },
      }),
    );
    expect(error.status).toBe(400);
    expect(error.message).toContain('rpgitem');
  });

  it('saves a role-playing game picked by link without its BGG id', async () => {
    await seed(db.db, { gameRows: [curated({ bggId: 7 })] });
    const lookupById = vi.fn<(bggId: number, rpg?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found({ ...WINGSPAN, bggId: 118267, rpg: true })),
    );
    const edited = await editedRow(deps({ lookupById }), {
      id: 'seti',
      details: { bgg: 'https://boardgamegeek.com/rpgitem/118267/x' },
    });
    expect(lookupById).toHaveBeenCalledWith(118267, true);
    expect(edited.bggId).toBeNull();
    // Its item id is kept apart, so the match shows again when the sheet reopens.
    expect(edited.rpgId).toBe(118267);
  });

  it('forgets a role-playing item when a board game is picked afterward', async () => {
    await seed(db.db, { gameRows: [curated({ bggId: null, rpgId: 118267 })] });
    const lookupById = vi.fn<(bggId: number, rpg?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found(WINGSPAN)),
    );
    const edited = await editedRow(deps({ lookupById }), { id: 'seti', details: { bgg: '266192' } });
    expect([edited.bggId, edited.rpgId]).toEqual([WINGSPAN.bggId, null]);
  });

  it("never reads the old board game's id for awards saved with a move to a role-playing game", async () => {
    await seed(db.db, { gameRows: [curated({ bggId: 7 })] });
    const lookupById = vi.fn<(bggId: number, rpg?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found({ ...WINGSPAN, bggId: 118267, rpg: true })),
    );
    const error = await refusal(
      editGame(deps({ lookupById }), {
        id: 'seti',
        details: { bgg: 'https://boardgamegeek.com/rpgitem/118267/x' },
        awards: [{ name: 'Prize', year: 2020, result: 'Winner' }],
      }),
    );
    expect([error.status, error.message]).toEqual([
      400,
      'SETI: Search for Extraterrestrial Intelligence has no BoardGameGeek match yet: match it first',
    ]);
    expect((await db.db.select().from(games).where(eq(games.id, 'seti')))[0].bggId).toBe(7);
  });

  it('refuses a value that is no id or link with a 400, and says unavailable with no lookup configured', async () => {
    expect((await refusal(previewBggId(deps(), 'wingspan'))).status).toBe(400);
    expect(await previewBggId(deps({ lookupById: null }), '266192')).toEqual({ outcome: 'unavailable' });
  });
});

describe('a name several BoardGameGeek games share', () => {
  const ambiguous: LookupResult = {
    outcome: 'ambiguous',
    matches: [
      { categories: [], mechanics: [], section: 'strategy', ...WINGSPAN, bggId: 1, year: 2007 },
      { categories: [], mechanics: [], section: 'strategy', ...WINGSPAN, bggId: 2, year: 2026 },
    ],
  };

  it('is shown as it is by a preview, for the owner to pick from', async () => {
    expect(await previewGame(deps({ lookup: () => Promise.resolve(ambiguous) }), 'Wingspan')).toEqual(ambiguous);
  });

  it('is never approved on a guess: with no picked details, the approval is refused and the suggestion waits', async () => {
    await seed(db.db, { suggestionRows: [pendingRow()] });
    const err = await refusal(
      decideSuggestion(deps({ lookup: () => Promise.resolve(ambiguous) }), { id: 'sug-aaaaaa', decision: 'approve' }),
    );
    expect([err.status, err.message]).toEqual([409, expect.stringContaining('several games called Wingspan')]);
    expect(err.extensions).toMatchObject({ code: 'AMBIGUOUS' });
    expect(await rows()).toMatchObject({ games: [], suggestions: [{ id: 'sug-aaaaaa', status: 'pending' }], info: [] });
  });

  it('is never added on a guess either', async () => {
    const err = await refusal(
      addGame(deps({ lookup: () => Promise.resolve(ambiguous) }), { game: 'Wingspan', name: 'Jess' }),
    );
    expect(err.status).toBe(409);
    expect(await rows()).toEqual({ games: [], suggestions: [], info: [] });
  });

  it('is approved with the details the owner picked', async () => {
    await seed(db.db, { suggestionRows: [pendingRow()] });
    await decideSuggestion(deps(), {
      id: 'sug-aaaaaa',
      decision: 'approve',
      details: { bggId: 2, year: 2026, min: 1, max: 5, mins: 70, desc: 'Birds.', kw: [], section: 'strategy' },
    });
    expect((await rows()).games).toMatchObject([{ id: 'wingspan', bggId: 2, year: 2026 }]);
  });
});

describe('listGames', () => {
  it("carries a wishlist game's write-up and its indexed rulebooks, which any game can have (#456)", async () => {
    await seed(db.db, {
      gameRows: [
        curated({ detail: [{ heading: 'The Idea', body: 'Listen.' }] }),
        curated({ id: 'bare', name: 'Bare' }),
      ],
    });
    await db.db.insert(rulebooks).values([
      { key: 'seti-rules', gameId: 'seti', position: 0, inSite: true, size: 1024, hash: 'abcdef012345' },
      { key: 'bare-rules', gameId: 'bare', position: 0 },
    ]);
    const { wishlist: wanted } = await listGames(deps(), 'https://store1.public.blob.vercel-storage.com');
    const seti = wanted.find((g) => g.id === 'seti')!;
    expect(seti.detail).toEqual([{ heading: 'The Idea', body: 'Listen.' }]);
    expect(seti.rulebooks).toEqual([expect.objectContaining({ key: 'seti-rules', size: 1024 })]);
    expect(seti.rulebooks[0]?.url).toContain('site/rules/seti-rules.pdf');
    // Not indexed yet: listed with no address, as the collection's are.
    expect(wanted.find((g) => g.id === 'bare')!.rulebooks).toEqual([expect.objectContaining({ url: null })]);
  });

  it("names a wishlist game's art in the store once indexed, and keeps its old image field as it was", async () => {
    const art = { artPath: 'art/seti-0123456789ab.webp', artHash: '0123456789ab' };
    await seed(db.db, {
      gameRows: [curated({ ...art, image: '/images/wishlist/seti.webp' }), curated({ id: 'bare', name: 'Bare' })],
    });
    const { wishlist: wanted } = await listGames(deps(), 'https://store1.public.blob.vercel-storage.com');
    expect(wanted.find((g) => g.id === 'seti')).toMatchObject({
      image: '/images/wishlist/seti.webp',
      art: { url: 'https://store1.public.blob.vercel-storage.com/art/seti-0123456789ab.webp', hash: '0123456789ab' },
    });
    expect(wanted.find((g) => g.id === 'bare')?.art).toBeNull();
    expect((await listGames(deps(), null)).wishlist.find((g) => g.id === 'seti')?.art).toBeNull();
  });

  it('answers the wishlist with notes, and every game BGG knows with its honours and the owner’s wins', async () => {
    await seed(db.db, {
      gameRows: [curated(), curated({ id: 'gone', name: 'Gone', status: 'removed' })],
      suggestionRows: [pendingRow()],
    });
    await decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', details: null });
    await db.db.update(suggestions).set({ note: 'Lovely' }).where(eq(suggestions.id, 'sug-aaaaaa'));
    const winner = { name: 'Spiel des Jahres', year: 2009, result: 'Winner' };
    await db.db.insert(bggInfo).values([
      { bggId: 36218, name: 'Dominion', honours: [winner], fetchedAt: 1 },
      { bggId: 209418, name: 'Dominion (2nd)', honours: [], honoursFrom: 36218, weight: 2.3, fetchedAt: 1 },
    ]);
    await db.db.insert(ownerAwards).values({ bggId: 209418, name: 'Dice Tower Best Game', year: 2009 });
    const answer = await listGames(deps(), null);
    expect(answer.wishlist.map((g) => [g.id, g.note])).toEqual([
      ['seti', ''],
      ['wingspan', 'Lovely'],
    ]);
    await addGame(deps({ now: () => 9000, randomId: () => 'sug-newest' }), {
      game: 'Azul',
      name: 'Jess',
      details: null,
    });
    expect((await listGames(deps(), null)).wishlist.map((g) => g.id)).toEqual(['seti', 'azul', 'wingspan']);
    expect(answer.bgg).toEqual([
      { bggId: 36218, name: 'Dominion', summary: null, weight: null, honours: [winner] },
      {
        bggId: 209418,
        name: 'Dominion (2nd)',
        summary: null,
        weight: 2.3,
        honours: [winner, { name: 'Dice Tower Best Game', year: 2009, result: 'Winner', own: true }],
      },
    ]);
  });

  it("shows the owner's awards for an id BGG hasn't been asked about yet, named by its game", async () => {
    await seed(db.db, { gameRows: [curated()] });
    const seti = (await rows()).games[0];
    await db.db.insert(ownerAwards).values([
      { bggId: seti.bggId!, name: 'Dice Tower Game of the Year', year: 2024 },
      { bggId: 77, name: 'Fixture Prize', year: 2010 },
    ]);
    expect((await listGames(deps(), null)).bgg).toEqual([
      {
        bggId: 77,
        name: 'BoardGameGeek 77',
        summary: null,
        weight: null,
        honours: [{ name: 'Fixture Prize', year: 2010, result: 'Winner', own: true }],
      },
      {
        bggId: seti.bggId,
        name: seti.name,
        summary: null,
        weight: null,
        honours: [{ name: 'Dice Tower Game of the Year', year: 2024, result: 'Winner', own: true }],
      },
    ]);
  });
});

describe('BoardGameGeek token problems', () => {
  beforeEach(() => vi.mocked(reportError).mockClear());

  it('reports a missing or refused token by name, never its value, and still answers', async () => {
    expect(await previewGame(deps({ lookup: () => Promise.resolve({ outcome: 'no-token' }) }), 'Azul')).toEqual({
      outcome: 'no-token',
    });
    expect(String(vi.mocked(reportError).mock.calls[0][1])).toMatch(/BGG_API_TOKEN is not set/);
    await previewGame(deps({ lookup: () => Promise.resolve({ outcome: 'refused', status: 401 }) }), 'Azul');
    expect(String(vi.mocked(reportError).mock.calls[1][1])).toMatch(/refused BGG_API_TOKEN \(HTTP 401\)/);
  });

  it('turns a throwing lookup into BGG not answering, logged, and a plain miss into nothing reported', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const throwing = (): Promise<LookupResult> => {
      return Promise.reject(new Error('boom'));
    };
    expect(await previewGame(deps({ lookup: throwing }), 'Azul')).toMatchObject({ outcome: 'unavailable' });
    expect(errSpy).toHaveBeenCalledWith('suggestions: BoardGameGeek lookup failed', expect.any(Error));
    errSpy.mockRestore();
    expect(await previewGame(deps({ lookup: () => Promise.resolve({ outcome: 'no-match' }) }), 'Azul')).toEqual({
      outcome: 'no-match',
    });
    expect(await previewGame(deps(), 'Azul')).toEqual({ outcome: 'unavailable' });
    expect(reportError).not.toHaveBeenCalled();
    expect((await refusal(previewGame(deps(), 'x'))).status).toBe(400);
  });
});

/** Previewed details, as the add form sends them back. */
const PREVIEWED = {
  bggId: WINGSPAN.bggId,
  year: WINGSPAN.year,
  min: WINGSPAN.min,
  max: WINGSPAN.max,
  mins: WINGSPAN.mins,
  desc: WINGSPAN.desc,
  kw: WINGSPAN.kw,
  img: WINGSPAN.img,
};
const add = (details: unknown, over: Partial<SuggestionsDeps> = {}) =>
  addGame(deps({ item: () => Promise.resolve(null), ...over }), { game: 'Wingspan', name: 'Jess', details });
const refused = async (details: unknown) => {
  const err = await refusal(add(details));
  expect(await rows()).toMatchObject({ games: [], suggestions: [] });
  return err.message;
};

describe('the details an add or an approval is sent with', () => {
  it.each([
    [{ ...PREVIEWED, min: 2.5 }, 'players must be whole numbers from 1 to 99, min at most max'],
    [{ ...PREVIEWED, min: 0 }, 'players must be whole numbers from 1 to 99, min at most max'],
    [{ ...PREVIEWED, min: 100, max: 99 }, 'players must be whole numbers from 1 to 99, min at most max'],
    [{ ...PREVIEWED, max: 100 }, 'players must be whole numbers from 1 to 99, min at most max'],
    [{ ...PREVIEWED, max: 'many' }, 'players must be whole numbers from 1 to 99, min at most max'],
    [{ ...PREVIEWED, mins: -1 }, 'minutes must be a whole number from 0 to 600'],
    [{ ...PREVIEWED, mins: 601 }, 'minutes must be a whole number from 0 to 600'],
    [{ ...PREVIEWED, mins: 2.5 }, 'minutes must be a whole number from 0 to 600'],
    [{ ...PREVIEWED, mins: '90' }, 'minutes must be a whole number from 0 to 600'],
    [{ ...PREVIEWED, desc: 5 }, 'description must be at most 5000 characters'],
    [{ ...PREVIEWED, desc: 'x'.repeat(5001) }, 'description must be at most 5000 characters'],
    [{ ...PREVIEWED, desc: 'bell\u0007' }, 'description must be at most 5000 characters'],
    [{ ...PREVIEWED, kw: 'strategy' }, 'keywords must be a short list of keyword ids'],
    [{ ...PREVIEWED, kw: Array(21).fill('strategy') }, 'keywords must be a short list of keyword ids'],
    [{ ...PREVIEWED, bggId: 2.5 }, 'bggId must be a positive whole number'],
    [{ ...PREVIEWED, year: '2019' }, 'year must be a whole number'],
    [{ ...PREVIEWED, year: -10_000 }, 'year must be a whole number'],
    [{ ...PREVIEWED, section: 'bogus' }, 'unknown wishlist type'],
    [{ ...PREVIEWED, section: 7 }, 'unknown wishlist type'],
    [{ ...PREVIEWED, weight: 0.9 }, 'weight must be from 1 to 5'],
    [{ ...PREVIEWED, weight: 5.1 }, 'weight must be from 1 to 5'],
    [{ ...PREVIEWED, weight: '3' }, 'weight must be from 1 to 5'],
  ])('refuses %o', async (details, message) => {
    expect(await refused(details)).toBe(message);
  });

  it('takes the edges of every limit, and leaves out what it is not sent', async () => {
    const img = `https://cf.geekdo-images.com/${'x'.repeat(500 - 'https://cf.geekdo-images.com/'.length)}`;
    expect(img).toHaveLength(500);
    const edge = { ...PREVIEWED, min: 99, max: 99, mins: 600, year: -9999, kw: Array(20).fill('strategy'), img };
    await add({ ...edge, desc: 'x'.repeat(5000), weight: 5, section: 'party' });
    const [stored] = (await rows()).games;
    expect(stored).toMatchObject({
      minPlayers: 99,
      maxPlayers: 99,
      players: '99+',
      minutes: 600,
      year: -9999,
      image: img,
      keywords: ['strategy'],
      section: 'party',
      bggId: 266192,
    });
    expect(stored.description).toHaveLength(5000);
    expect((await rows()).info[0].weight).toBe(5);
    await db.db.delete(suggestions).where(ne(suggestions.id, ''));
    await db.db.delete(games).where(ne(games.id, ''));
    await add({ min: 1, max: 1, mins: 1, desc: 'A', kw: [], weight: 1, year: 9999 });
    expect((await rows()).games.map((g) => [g.year, g.image, g.bggId, g.section, g.players, g.dur])).toEqual([
      [9999, null, null, null, '1', '1 min'],
    ]);
  });

  it.each([
    [{ min: 3, max: 99 }, '3+'],
    [{ min: 3, max: 98 }, '3–98'],
    [{ min: 3, max: 3 }, '3'],
    [{ min: 2, max: 4 }, '2–4'],
  ])('words the players of %o as %s', async (players, label) => {
    await add({ ...PREVIEWED, ...players });
    expect((await rows()).games[0].players).toBe(label);
  });

  it('words no playing time as none, and any as its minutes', async () => {
    await add({ ...PREVIEWED, mins: 0 });
    expect((await rows()).games[0]).toMatchObject({ dur: null, minutes: 0 });
  });

  it('asks BGG for a summary only for details that name an entry', async () => {
    const item = vi.fn(() => Promise.resolve(null));
    await add({ min: 1, max: 4, mins: 30, desc: '', kw: [] }, { item });
    expect(item).not.toHaveBeenCalled();
    expect((await rows()).info).toEqual([]);
  });

  it('cuts what BGG sends to the table, and keeps only the awards that are filled in', async () => {
    const item = vi.fn(() =>
      Promise.resolve({
        name: 'N'.repeat(250),
        honours: [
          { name: '  ', year: 2000, result: 'Winner' },
          { name: 'Blank result', year: 2001, result: '  ' },
          { name: 'A'.repeat(250), year: 2002, result: 'R'.repeat(60) },
        ],
      }),
    );
    await add(PREVIEWED, { item });
    const [info] = (await rows()).info;
    expect(info.name).toBe('N'.repeat(200));
    expect(info.summary).toBeNull();
    expect(info.honours).toEqual([{ name: 'A'.repeat(200), year: 2002, result: 'R'.repeat(40) }]);
  });

  it("refreshes a stored row with BGG's answer, keeping a weight BGG did not send", async () => {
    await db.db
      .insert(bggInfo)
      .values({ bggId: 266192, name: 'Old name', summary: 'Old.', honours: [], weight: 3.3, fetchedAt: 1 });
    const item = () => Promise.resolve({ name: 'Wingspan', summary: 'New.', honours: [] });
    await add(PREVIEWED, { item });
    expect((await rows()).info).toEqual([
      {
        bggId: 266192,
        name: 'Wingspan',
        summary: 'New.',
        honours: [],
        honoursFrom: null,
        weight: 3.3,
        fetchedAt: 5000,
      },
    ]);
  });

  it('replaces a stored weight with a new one, and leaves a stored name when BGG sent none', async () => {
    await db.db
      .insert(bggInfo)
      .values({ bggId: 266192, name: 'Kept name', summary: 'Kept.', honours: [], weight: 3.3, fetchedAt: 1 });
    await add({ ...PREVIEWED, weight: 2.5 });
    expect((await rows()).info).toEqual([
      { bggId: 266192, name: 'Kept name', summary: 'Kept.', honours: [], honoursFrom: null, weight: 2.5, fetchedAt: 1 },
    ]);
  });
});

describe("a game's readable id", () => {
  it('is its name, numbered when a game or suggestion already has it', async () => {
    await seed(db.db, { suggestionRows: [pendingRow({ id: 'cat-in-the-box', gameName: 'Something else' })] });
    await addGame(deps({ lookup: null }), { game: 'Cat in the Box', name: 'Jess' });
    expect((await rows()).games.map((g) => g.id)).toEqual(['cat-in-the-box-2']);
    expect((await rows()).suggestions.map((x) => x.gameId)).toContain('cat-in-the-box-2');
  });

  it('falls back to the suggestion id for a name with no letter or digit', async () => {
    await addGame(deps({ lookup: null, randomId: () => 'sug-zzzzzz' }), { game: '!!!', name: 'Jess' });
    expect((await rows()).games.map((g) => g.id)).toEqual(['sug-zzzzzz']);
  });
});

describe('what an approval or add does when nothing was looked up', () => {
  it('saves a game with no details when there is no lookup, saying nothing of one', async () => {
    const added = await addGame(deps({ lookup: null }), { game: 'Azul', name: 'Jess' });
    expect(added).toEqual({
      item: {
        id: 'sug-bbbbbb',
        game: 'Azul',
        name: 'Jess',
        note: '',
        status: 'approved',
        createdAt: 5000,
        decidedAt: 5000,
        source: 'owner',
      },
    });
    await seed(db.db, { suggestionRows: [pendingRow()] });
    const decided = await decideSuggestion(deps({ lookup: null }), { id: 'sug-aaaaaa', decision: 'approve' });
    expect(decided.lookup).toBeUndefined();
    expect(decided.item?.status).toBe('approved');
    expect((await rows()).games.map((g) => [g.id, g.bggId])).toEqual([
      ['azul', null],
      ['wingspan', null],
    ]);
  });

  it('keeps what BGG found for an added game, and for one an owner-made suggestion became', async () => {
    await addGame(deps({ lookup: () => Promise.resolve(found(WINGSPAN)) }), { game: 'Wingspan', name: 'Jess' });
    expect((await rows()).info.map((i) => [i.bggId, i.name, i.summary])).toEqual([
      [266192, 'Wingspan', 'Attract birds.'],
    ]);
    await seed(db.db, { suggestionRows: [pendingRow({ id: 'sug-cccccc', gameName: 'Azul', source: 'owner' })] });
    await decideSuggestion(deps(), { id: 'sug-cccccc', decision: 'approve' });
    expect((await rows()).games.find((g) => g.id === 'azul')?.suggestedBy).toBeNull();
  });

  it('refuses a decided suggestion before looking anything up', async () => {
    await seed(db.db, { suggestionRows: [pendingRow({ status: 'denied' })] });
    const lookup = vi.fn(() => Promise.resolve(found(WINGSPAN)));
    const err = await refusal(decideSuggestion(deps({ lookup }), { id: 'sug-aaaaaa', decision: 'approve', game: 'x' }));
    expect([err.status, err.message]).toEqual([409, 'Wingspan was already denied']);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('names what a suggestion became when it was decided, or deleted, meanwhile', async () => {
    await seed(db.db, { suggestionRows: [pendingRow()] });
    const racing = (change: () => Promise<unknown>) =>
      new Proxy(db.db, {
        get(target, key) {
          const value = Reflect.get(target, key) as unknown;
          if (key !== 'transaction') return value;
          return async (run: Parameters<LibSQLDatabase['transaction']>[0]) => {
            await change();
            return target.transaction(run);
          };
        },
      });
    const decidedMeanwhile = racing(() =>
      db.db.update(suggestions).set({ status: 'approved' }).where(eq(suggestions.id, 'sug-aaaaaa')),
    );
    const first = await refusal(
      decideSuggestion(deps({ db: () => Promise.resolve(decidedMeanwhile) }), { id: 'sug-aaaaaa', decision: 'deny' }),
    );
    expect(first.message).toBe('Wingspan was already approved');
    await db.db.update(suggestions).set({ status: 'pending' }).where(eq(suggestions.id, 'sug-aaaaaa'));
    const deletedMeanwhile = racing(() => db.db.delete(suggestions).where(eq(suggestions.id, 'sug-aaaaaa')));
    const second = await refusal(
      decideSuggestion(deps({ db: () => Promise.resolve(deletedMeanwhile) }), { id: 'sug-aaaaaa', decision: 'deny' }),
    );
    expect(second.message).toBe('Wingspan was already decided');
  });

  it('shows no decision time for a suggestion still waiting', async () => {
    await seed(db.db, { suggestionRows: [pendingRow()] });
    expect(await pendingList(deps())).toEqual([
      {
        id: 'sug-aaaaaa',
        game: 'Wingspan',
        name: 'Alex',
        note: '',
        status: 'pending',
        createdAt: 1000,
        source: 'friend',
      },
    ]);
  });
});

describe('input that is not text', () => {
  it('is refused by name, game and id rather than read', async () => {
    expect((await refusal(suggestGame(deps(), { game: 'Azul', name: 123 }))).status).toBe(400);
    expect((await refusal(suggestGame(deps(), { game: 123, name: 'Sam' }))).status).toBe(400);
    expect((await suggestGame(deps(), { game: 'Azul', name: 'Sam', note: 123 })).note).toBe('');
    const id = ['sug-aaaaaa'];
    await seed(db.db, { suggestionRows: [pendingRow()], gameRows: [curated()] });
    expect((await refusal(decideSuggestion(deps(), { id, decision: 'deny' }))).message).toBe('invalid id');
    expect((await refusal(openEmailed(deps(), id))).status).toBe(400);
    expect((await refusal(editGame(deps(), { id: ['seti'], game: 'SETI' }))).message).toBe('invalid id');
  });

  it('is trimmed, and held to the limits at their edges', async () => {
    expect((await suggestGame(deps(), { game: 'Go', name: '  Sam  ', note: 'n'.repeat(200) })).name).toBe('Sam');
    await db.db.delete(suggestions).where(ne(suggestions.id, ''));
    expect((await suggestGame(deps(), { game: 'g'.repeat(80), name: 'Sam' })).game).toBe('g'.repeat(80));
    expect((await refusal(suggestGame(deps(), { game: 'g'.repeat(81), name: 'Sam' }))).status).toBe(400);
    expect((await refusal(suggestGame(deps(), { game: 'Azul', name: 'Sam', note: 'n'.repeat(201) }))).status).toBe(400);
    expect((await refusal(suggestGame(deps(), { game: 'Az\u0007ul', name: 'Sam' }))).status).toBe(400);
  });

  it("keeps the typed spelling when BGG's differs only by something not allowed in a name", async () => {
    const spelling = () => Promise.resolve('Azul\u0007');
    expect((await suggestGame(deps({ spelling }), { game: 'azul', name: 'Sam' })).game).toBe('azul');
  });
});

describe('suggestGame beside other games', () => {
  it("is not held up by another game's waiting suggestion, and leaves another game's unsent one alone", async () => {
    await seed(db.db, {
      suggestionRows: [pendingRow(), pendingRow({ id: 'sug-uuuuuu', gameName: 'Root', name: 'Sam', status: 'unsent' })],
    });
    const item = await suggestGame(deps(), { game: 'Azul', name: 'Sam' });
    expect(item.id).toBe('sug-bbbbbb');
    expect((await rows()).suggestions.map((r) => [r.id, r.gameName, r.status]).sort()).toEqual([
      ['sug-aaaaaa', 'Wingspan', 'pending'],
      ['sug-bbbbbb', 'Azul', 'pending'],
      ['sug-uuuuuu', 'Root', 'unsent'],
    ]);
  });
});

describe('the clock and the ids when none is given', () => {
  afterEach(() => vi.useRealTimers());

  it('stamp an add, a suggestion and a move of entry with the real time and a minted id', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(123_456);
    const own = deps({ now: undefined, randomId: undefined });
    const added = await addGame(own, { game: 'Azul', name: 'Jess' });
    expect(added.item).toMatchObject({ createdAt: 123_456, decidedAt: 123_456 });
    expect(added.item?.id).toMatch(/^sug-[0-9a-f]{12}$/);
    const suggested = await suggestGame(own, { game: 'Root', name: 'Sam' });
    expect(suggested.createdAt).toBe(123_456);
    expect(suggested.id).toMatch(/^sug-[0-9a-f]{12}$/);
    await seed(db.db, { suggestionRows: [pendingRow()] });
    const decided = await decideSuggestion(own, { id: 'sug-aaaaaa', decision: 'deny' });
    expect(decided.item?.decidedAt).toBe(123_456);
    await seed(db.db, { gameRows: [curated()] });
    const lookupById = () => Promise.resolve(found({ ...WINGSPAN, bggId: 5 }));
    await editGame(deps({ now: undefined, lookupById }), { id: 'seti', details: { bgg: '5' } });
    expect((await rows()).info.find((i) => i.bggId === 5)?.fetchedAt).toBe(123_456);
  });
});

describe('BoardGameGeek failures that report', () => {
  it('capture a throw as an exception, and an unavailable answer with no cause as nothing', async () => {
    sentry.captureException.mockClear();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = new Error('boom');
    await previewGame(
      deps({
        lookup: () => {
          return Promise.reject(boom);
        },
      }),
      'Azul',
    );
    expect(sentry.captureException).toHaveBeenCalledExactlyOnceWith(boom);
    errSpy.mockClear();
    sentry.captureException.mockClear();
    await previewGame(deps({ lookup: () => Promise.resolve({ outcome: 'unavailable' }) }), 'Azul');
    await previewGame(deps({ lookup: () => Promise.resolve({ outcome: 'no-match' }) }), 'Azul');
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('editGame, details and names', () => {
  const CONTAINER = { ...WINGSPAN, bggId: 453740, name: 'Container', min: 3, max: 5, mins: 90, desc: 'Ports.' };
  beforeEach(() => seed(db.db, { gameRows: [curated({ keywords: ['party'], section: 'party' })] }));

  const stored = async () => (await db.db.select().from(games).where(eq(games.id, 'seti')))[0];

  it('edits a game in any place but refuses a removed one, saying it is off the list', async () => {
    await seed(db.db, {
      gameRows: [
        curated({ id: 'azul', name: 'Azul', bggId: 1, status: 'owned', short: 's', collectionGroup: 'coop' }),
        curated({ id: 'gone', name: 'Gone', bggId: 2, status: 'removed' }),
      ],
    });
    expect(await editGame(deps(), { id: 'azul', game: 'Azul 2' })).toEqual({ id: 'azul', name: 'Azul 2' });
    const err = await refusal(editGame(deps(), { id: 'gone', game: 'Gone 2' }));
    expect([err.status, err.message]).toEqual([409, 'Gone is taken off the list']);
  });

  it('refuses a name too short or of the wrong type, and takes a spelling of its own name', async () => {
    const err = await refusal(editGame(deps(), { id: 'seti', game: 'x' }));
    expect([err.status, err.message]).toEqual([400, 'game must be 2–80 characters']);
    const renamed = await editGame(deps(), { id: 'seti', game: 'seti: SEARCH for extraterrestrial intelligence' });
    expect(renamed.name).toBe('seti: SEARCH for extraterrestrial intelligence');
  });

  it('takes a null bgg as no entry to move to', async () => {
    const lookupById = vi.fn(() => Promise.resolve(found(CONTAINER)));
    await editGame(deps({ lookupById }), { id: 'seti', details: { bgg: null, min: 2 } });
    expect(lookupById).not.toHaveBeenCalled();
    expect(await stored()).toMatchObject({ minPlayers: 2, bggId: 418059 });
  });

  // What the owner changed stays whole (players, time and text each as a unit); the rest is BGG's.
  it.each([
    ['min', { min: 2 }, { minPlayers: 2, maxPlayers: 4 }],
    ['max', { max: 3 }, { minPlayers: 1, maxPlayers: 3 }],
    ['time', { mins: 45 }, { minutes: 45 }],
    ['text', { desc: 'Mine.' }, { description: 'Mine.' }],
  ])('keeps only the %s the owner changed when moving to an entry', async (_what, change, kept) => {
    const lookupById = () => Promise.resolve(found(CONTAINER));
    await editGame(deps({ lookupById }), { id: 'seti', details: { bgg: '453740', ...change } });
    const bggs = { minPlayers: 3, maxPlayers: 5, minutes: 90, description: 'Ports.' };
    expect(await stored()).toMatchObject({ ...bggs, ...kept });
  });

  it('words the players and time of an edit, none for no minutes', async () => {
    const words = async (details: object) => {
      await editGame(deps(), { id: 'seti', details });
      const row = await stored();
      return [row.players, row.dur];
    };
    expect(await words({ min: 2 })).toEqual(['2–4', '40–160 min']);
    expect(await words({ max: 5 })).toEqual(['2–5', '40–160 min']);
    expect(await words({ mins: 90 })).toEqual(['2–5', '40–90 min']);
    expect(await words({ mins: 0 })).toEqual(['2–5', null]);
  });

  it("renames a stored BGG row to the entry's own name, and falls back to the game's when it has none", async () => {
    await db.db.insert(bggInfo).values({ bggId: 453740, name: 'Old name', honours: [], fetchedAt: 1 });
    await editGame(deps({ lookupById: () => Promise.resolve(found(CONTAINER)) }), {
      id: 'seti',
      details: { bgg: '453740' },
    });
    expect((await rows()).info.map((i) => [i.bggId, i.name])).toEqual([[453740, 'Container']]);
    await db.db.delete(bggInfo).where(ne(bggInfo.bggId, 0));
    await editGame(deps({ lookupById: () => Promise.resolve(found({ ...CONTAINER, bggId: 7, name: '' })) }), {
      id: 'seti',
      details: { bgg: '7' },
    });
    expect((await rows()).info.map((i) => [i.bggId, i.name])).toEqual([
      [7, 'SETI: Search for Extraterrestrial Intelligence'],
    ]);
  });
});

describe('editGame leaves what it was not asked to change', () => {
  it('keeps a stored players label when only the text is edited', async () => {
    await seed(db.db, { gameRows: [curated({ players: '1-4' })] });
    await editGame(deps(), { id: 'seti', details: { desc: 'New words.' } });
    const [row] = await db.db.select().from(games).where(eq(games.id, 'seti'));
    expect([row.players, row.description]).toEqual(['1-4', 'New words.']);
  });
});

describe('editGame, what it reads and what it leaves', () => {
  const stored = async (id = 'seti') => (await db.db.select().from(games).where(eq(games.id, id)))[0];
  const edit = (details: unknown, id = 'seti') => editGame(deps(), { id, details });
  const why = async (p: Promise<unknown>) => {
    const err = await refusal(p);
    return [err.status, err.message];
  };

  it('refuses details that are not an object', async () => {
    await seed(db.db, { gameRows: [curated()] });
    for (const bad of [null, 'x', 5, []]) {
      expect(await why(edit(bad))).toEqual([400, 'details must be an object']);
    }
  });

  it('keeps the section it has when only the words change, and clears it for a type of null', async () => {
    await seed(db.db, { gameRows: [curated({ keywords: ['party'], section: 'party' })] });
    await edit({ desc: 'New words.' });
    expect((await stored()).section).toBe('party');
    await edit({ type: null });
    expect((await stored()).section).toBeNull();
  });

  it('makes a single playing time follow the longest, and keeps a range under it', async () => {
    await seed(db.db, {
      gameRows: [
        curated({ dur: '45 min', minutes: 45 }),
        curated({ id: 'azul', name: 'Azul', bggId: 1, dur: '30–45 min', minutes: 45 }),
      ],
    });
    await edit({ mins: 60 });
    await edit({ mins: 60 }, 'azul');
    expect((await stored()).dur).toBe('1 hr');
    expect((await stored('azul')).dur).toBe('30–60 min');
    await edit({ from: 0, mins: 60 }, 'azul');
    expect((await stored('azul')).dur).toBe('1 hr');
  });

  it('refuses a shortest time that is not a whole number in range or is over the longest', async () => {
    await seed(db.db, { gameRows: [curated()] });
    const message = 'the shortest time can be at most the longest';
    for (const details of [{ from: 'x' }, { from: -1 }, { from: 1.5 }, { from: 200, mins: 100 }]) {
      expect(await why(edit(details))).toEqual([400, message]);
    }
  });

  it.each([
    ['40–160 min', '40–200 min'],
    ['40 – 160 min', '40–200 min'],
    ['40–160min', '40–200 min'],
    ['x 40–160 min', '200 min'],
    ['1–8 hrs', '60–200 min'],
  ])('reads the shortest time of the label %j as the edit starts', async (dur, expected) => {
    await seed(db.db, { gameRows: [curated({ dur, minutes: 160 })] });
    await edit({ mins: 200 });
    expect((await stored()).dur).toBe(expected);
  });

  it('leaves a stored playing time label as it is when the time is not edited', async () => {
    await seed(db.db, { gameRows: [curated({ dur: '1–8 hrs', minutes: 480 })] });
    await edit({ desc: 'Words.' });
    expect((await stored()).dur).toBe('1–8 hrs');
  });

  it('takes a short line of exactly the limit, and refuses one over it or not text', async () => {
    await seed(db.db, { gameRows: [curated()] });
    await edit({ short: 'x'.repeat(SHORT_MAX) });
    expect((await stored()).short).toBe('x'.repeat(SHORT_MAX));
    const message = `the short description must be at most ${SHORT_MAX} characters`;
    for (const short of ['x'.repeat(SHORT_MAX + 1), 5, null]) {
      expect(await why(edit({ short }))).toEqual([400, message]);
    }
  });

  it('clears a wishlist game’s short line on a blank, keeps a collection game’s, and leaves one that is the same', async () => {
    await seed(db.db, {
      gameRows: [
        curated({ short: 'Mine.', bggSummary: true }),
        curated({ id: 'blank', name: 'Blank', bggId: 2, short: null, bggSummary: true }),
        curated({ id: 'azul', name: 'Azul', bggId: 1, status: 'owned', short: 'Shelf.', collectionGroup: 'strat' }),
        curated({ id: 'same', name: 'Same', bggId: 3, short: 'Same.', bggSummary: true }),
      ],
    });
    await edit({ short: '' });
    expect(await stored()).toMatchObject({ short: null, bggSummary: false });
    await edit({ short: '' }, 'blank');
    expect(await stored('blank')).toMatchObject({ short: null, bggSummary: true });
    await edit({ short: '' }, 'azul');
    expect(await stored('azul')).toMatchObject({ short: 'Shelf.' });
    await edit({ short: ' Same. ', min: 2 }, 'same');
    expect(await stored('same')).toMatchObject({ short: 'Same.', bggSummary: true });
    await edit({ short: 'Other.' }, 'same');
    expect(await stored('same')).toMatchObject({ short: 'Other.', bggSummary: false });
  });

  it('files a wishlist game again only when its players, time or keywords changed', async () => {
    const row = (id: string, over: object = {}) =>
      curated({
        id,
        name: id,
        bggId: id.length,
        keywords: ['party', 'family'],
        section: 'strategy',
        minPlayers: 2,
        maxPlayers: 4,
        minutes: 160,
        dur: '160 min',
        ...over,
      });
    const ids = ['aa', 'bbb', 'cccc', 'ddddd', 'eeeeee', 'fffffff'];
    await seed(db.db, { gameRows: ids.map((id) => row(id)) });
    const section = async (id: string) => (await stored(id)).section;
    await edit({ desc: 'Only words.' }, 'aa');
    await edit({ kw: ['family', 'party'] }, 'bbb');
    expect([await section('aa'), await section('bbb')]).toEqual(['strategy', 'strategy']);
    await edit({ max: 5 }, 'cccc');
    await edit({ mins: 90 }, 'ddddd');
    await edit({ kw: ['party', 'family', 'word'] }, 'eeeeee');
    await edit({ kw: ['party', 'word'] }, 'fffffff');
    for (const id of ['cccc', 'ddddd', 'eeeeee', 'fffffff']) expect(await section(id)).toBe('party');
    expect(await section('cccc')).toBe(inferSectionFromEdit({ max: 5, mins: 160, kw: ['party', 'family'] }));
  });

  it('puts a collection game in a group again only when its players, time or keywords changed', async () => {
    const row = (id: string, bggId: number) =>
      curated({
        id,
        name: id,
        bggId,
        status: 'owned',
        short: 's',
        keywords: ['strategy'],
        section: null,
        collectionGroup: 'coop',
        minutes: 160,
        dur: '160 min',
      });
    await seed(db.db, { gameRows: [row('aa', 1), row('bb', 2)] });
    await edit({ desc: 'Only words.' }, 'aa');
    expect((await stored('aa')).collectionGroup).toBe('coop');
    await edit({ kw: ['word'] }, 'bb');
    expect((await stored('bb')).collectionGroup).toBe(inferGroup({ kw: ['word'] }));
  });

  it('keeps a collection game’s own image through an edit, and refuses a wishlist game’s that no longer fits', async () => {
    await seed(db.db, {
      gameRows: [
        curated({ image: '/images/old.jpg' }),
        curated({
          id: 'azul',
          name: 'Azul',
          bggId: 1,
          status: 'owned',
          short: 's',
          collectionGroup: 'strat',
          image: '/images/old.jpg',
        }),
      ],
    });
    await edit({ desc: 'Words.' }, 'azul');
    expect((await stored('azul')).image).toBe('/images/old.jpg');
    const error = await edit({ desc: 'Words.' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((await stored()).description).toBe('Search the stars.');
  });
});

describe('box art covers and picks, what is reported and what is refused', () => {
  const PICK = { imageId: 77, zoom: 0.5, x: 0.5, y: 0.5 };
  const art = () => ({
    deadline: () => new AbortController().signal,
    locate: vi.fn(() => Promise.resolve(new URL('https://cf.geekdo-images.com/l/pic77.jpg'))),
    download: vi.fn(() => Promise.resolve(new Uint8Array([9]))),
    convert: vi.fn(() => Promise.resolve(new Uint8Array([1]))),
    put: vi.fn(async () => {}),
  });

  it('answers unavailable with no covers service, and reports only what the owner can fix', async () => {
    expect(await boxArtCovers(deps(), 5)).toEqual({ outcome: 'unavailable', covers: [] });
    expect(reportError).not.toHaveBeenCalled();
    expect(await boxArtCovers(deps({ covers: () => Promise.resolve({ outcome: 'unavailable' }) }), 5)).toEqual({
      outcome: 'unavailable',
      covers: [],
    });
    expect(await boxArtCovers(deps({ covers: () => Promise.resolve({ outcome: 'none' }) }), 5)).toEqual({
      outcome: 'none',
      covers: [],
    });
    expect(reportError).not.toHaveBeenCalled();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it('captures and logs a throw as an exception, naming covers', async () => {
    const cause = new Error('boom');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const answer = await boxArtCovers(
      deps({
        covers: () => {
          return Promise.reject(cause);
        },
      }),
      5,
    );
    expect(answer).toEqual({ outcome: 'unavailable', covers: [] });
    expect(sentry.captureException).toHaveBeenCalledWith(cause);
    expect(log).toHaveBeenCalledWith('suggestions: BoardGameGeek covers failed', cause);
    sentry.captureException.mockClear();
    await boxArtCovers(deps({ covers: () => Promise.resolve({ outcome: 'refused', status: 401 }) }), 5);
    await boxArtCovers(deps({ covers: () => Promise.resolve({ outcome: 'no-token' }) }), 5);
    expect(sentry.captureException).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('refuses a pick where either the store or the covers service is missing, with a 503', async () => {
    await seed(db.db, { gameRows: [curated()] });
    const covers = () => Promise.resolve({ outcome: 'found' as const, covers: [] });
    for (const over of [{ art: art() }, { covers }]) {
      const err = await refusal(editGame(deps(over), { id: 'seti', details: { art: PICK } }));
      expect(err.status).toBe(503);
    }
  });

  it('names a renamed game in what it refuses of its cover, and passes on an error that is not the store’s', async () => {
    await seed(db.db, { gameRows: [curated()] });
    const covers = () => Promise.resolve({ outcome: 'none' as const });
    const err = await refusal(
      editGame(deps({ art: art(), covers }), { id: 'seti', game: 'Renamed', details: { art: PICK } }),
    );
    expect(err.message).toBe("that cover is not one of Renamed's English editions on BoardGameGeek");
    const broken = art();
    broken.locate = vi.fn(() => {
      return Promise.reject(new TypeError('not the store'));
    });
    const thrown = await editGame(deps({ art: broken, covers: oneCover }), {
      id: 'seti',
      details: { art: PICK },
    }).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(TypeError);
    expect(thrown).not.toBeInstanceOf(ApiError);
  });
});

describe('editGame, replacing the art it had', () => {
  const PICK = { imageId: 77, zoom: 0.5, x: 0.5, y: 0.5 };
  const WEBP = new Uint8Array([1, 2, 3]);
  const HASH = contentHash(WEBP);
  const art = () => ({
    deadline: () => new AbortController().signal,
    locate: () => Promise.resolve(new URL('https://cf.geekdo-images.com/l/pic77.jpg')),
    download: () => Promise.resolve(new Uint8Array([9])),
    convert: () => Promise.resolve(WEBP),
    put: async () => {},
  });
  const edit = (over: Partial<SuggestionsDeps>) =>
    editGame(deps({ art: art(), covers: oneCover, ...over }), { id: 'seti', details: { art: PICK } });

  it('drops the file it replaces, but never the one it has just written again', async () => {
    const OLD = artPath('seti', 'aaaaaaaaaaaa');
    await seed(db.db, { gameRows: [curated({ artPath: OLD, artHash: 'aaaaaaaaaaaa' })] });
    const files = { list: vi.fn(() => Promise.resolve([])), del: vi.fn(async () => {}) };
    await edit({ files });
    expect(files.del).toHaveBeenCalledWith([OLD]);
    files.del.mockClear();
    await edit({ files });
    expect(files.del).not.toHaveBeenCalled();
    expect((await db.db.select().from(games).where(eq(games.id, 'seti')))[0]).toMatchObject({
      artPath: artPath('seti', HASH),
    });
  });

  it('reports a file it could not delete, and says nothing where no files are deleted', async () => {
    const OLD = artPath('seti', 'aaaaaaaaaaaa');
    await seed(db.db, { gameRows: [curated({ artPath: OLD, artHash: 'aaaaaaaaaaaa' })] });
    const failure = new Error('store down');
    const files = {
      list: vi.fn(() => Promise.resolve([])),
      del: vi.fn(() => {
        return Promise.reject(failure);
      }),
    };
    await edit({ files });
    expect(reportError).toHaveBeenCalledTimes(1);
    const [message, error] = vi.mocked(reportError).mock.calls[0];
    expect(message).toBe('suggestions: deleting a box art that was not saved failed');
    expect((error as Error).cause).toBe(failure);
    vi.mocked(reportError).mockClear();
    await db.db.update(games).set({ artPath: OLD, artHash: 'aaaaaaaaaaaa' }).where(eq(games.id, 'seti'));
    await edit({});
    expect(reportError).not.toHaveBeenCalled();
  });

  it('takes the time as the owner set it when only the shortest changed beside a new entry', async () => {
    await seed(db.db, { gameRows: [curated({ dur: '40–160 min', minutes: 160 })] });
    const lookupById = () =>
      Promise.resolve(
        found({ ...WINGSPAN, bggId: 453740, name: 'Container', min: 3, max: 5, mins: 90, desc: 'Ports.' }),
      );
    await editGame(deps({ lookupById }), { id: 'seti', details: { bgg: '453740', from: 30 } });
    const row = (await db.db.select().from(games).where(eq(games.id, 'seti')))[0];
    expect([row.minutes, row.dur]).toEqual([160, '30–160 min']);
  });

  it('changes the short line of a collection game to a new one', async () => {
    await seed(db.db, {
      gameRows: [curated({ status: 'owned', short: 'Old.', collectionGroup: 'strat' })],
    });
    await editGame(deps(), { id: 'seti', details: { short: 'New.' } });
    expect((await db.db.select().from(games).where(eq(games.id, 'seti')))[0].short).toBe('New.');
  });
});
