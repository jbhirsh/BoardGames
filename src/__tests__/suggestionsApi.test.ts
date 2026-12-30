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
} from '../../api/_resolvers/suggestions';
import { previewGame } from '../../api/_resolvers/lookups';
import { editGame } from '../../api/_resolvers/editGame';
import { ApiError } from '../../api/_resolvers/errors';
import { bggInfo, games, suggestions } from '../../api/_db/schema';
import { resendMailer, type Mail } from '../../api/_lib/mail';
import { reportError } from '../../api/_lib/sentry';
import { type GameDetails, type LookupResult } from '../../api/_lib/bgg';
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
