// What editGame reads, reports and leaves (split from suggestionsApi.test.ts).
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
import { boxArtCovers } from '../../api/_resolvers/lookups';
import { editGame } from '../../api/_resolvers/editGame';
import { ApiError } from '../../api/_resolvers/errors';
import { bggInfo, games, suggestions } from '../../api/_db/schema';
import { reportError } from '../../api/_lib/sentry';
import { type GameDetails, type LookupResult } from '../../api/_lib/bgg';
import { artPath, contentHash } from '../../api/_lib/blobFiles';
import { SHORT_MAX } from '../../api/_lib/limits';
import { inferGroup, inferSectionFromEdit } from '../../api/_lib/section';
import { testDb, type TestDb } from './helpers/testDb';
import { curated, seed } from './helpers/rows';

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
beforeEach(async () => {
  db = await testDb();
});
afterEach(() => db.close());

/** The services' dependencies on the test's database, with `over` changed. */
const deps = (over: Partial<SuggestionsDeps> = {}): SuggestionsDeps => ({
  db: () => Promise.resolve(db.db),
  mailer: {
    send: vi.fn(() => Promise.resolve()),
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
