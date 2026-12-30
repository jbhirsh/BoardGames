// @vitest-environment node
import type { SuggestionsDeps } from '../../api/_resolvers/deps';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Reports go through reportError: spied here, still the real one.
vi.mock('../../api/_lib/sentry.js', async (importActual) => {
  const actual = await importActual<typeof import('../../api/_lib/sentry')>();
  return { ...actual, reportError: vi.fn(actual.reportError) };
});
import { eq } from 'drizzle-orm';
import { games, suggestions } from '../../api/_db/schema';
import { artPath, contentHash, type FileStoreDeps } from '../../api/_lib/blobFiles';
import { ArtFailure, type ArtDeps } from '../../api/_lib/boxArt';
import type { Cover, CoversResult } from '../../api/_lib/editions';
import { reportError } from '../../api/_lib/sentry';
import { ApiError } from '../../api/_resolvers/errors';
import { addGame, decideSuggestion } from '../../api/_resolvers/suggestions';
import { boxArtCovers } from '../../api/_resolvers/lookups';
import { editGame } from '../../api/_resolvers/editGame';
import { curated, pendingRow, seed } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

// Picking box art from English editions (#408): checked, cut and stored
// before one transaction, file dropped if it fails.

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  vi.mocked(reportError).mockClear();
});
afterEach(() => db.close());

const COVER: Cover = {
  imageId: 77,
  thumbnail: 'https://cf.geekdo-images.com/t/pic77.jpg',
  name: 'Skull',
  main: true,
  image: 'https://cf.geekdo-images.com/o/pic77.jpg',
};
const OTHER: Cover = {
  imageId: 88,
  thumbnail: 'https://cf.geekdo-images.com/t/pic88.jpg',
  name: 'Skull and Roses',
  main: false,
  image: 'https://cf.geekdo-images.com/o/pic88.jpg',
};
const PICK = { imageId: 77, zoom: 0.6, x: 0.25, y: 0.75 };
const WEBP = new Uint8Array([1, 2, 3, 4, 5]);
const HASH = contentHash(WEBP);
const DETAILS = { bggId: 92415, year: 2011, min: 3, max: 6, mins: 30, desc: 'Bluff.', kw: ['party'], section: 'party' };

interface Fakes {
  art: ArtDeps;
  files: FileStoreDeps;
  covers: ReturnType<typeof vi.fn<(bggId: number, signal: AbortSignal) => Promise<CoversResult>>>;
}
const fakes = (
  over: Partial<ArtDeps> = {},
  covers: CoversResult = { outcome: 'found', covers: [COVER, OTHER] },
): Fakes => ({
  art: {
    deadline: () => new AbortController().signal,
    locate: vi.fn(() => Promise.resolve(new URL('https://cf.geekdo-images.com/l/pic77.jpg'))),
    download: vi.fn(() => Promise.resolve(new Uint8Array([9, 9]))),
    convert: vi.fn(() => Promise.resolve(WEBP)),
    put: vi.fn(async () => {}),
    ...over,
  },
  files: { list: vi.fn(() => Promise.resolve([])), del: vi.fn(async () => {}) },
  covers: vi.fn(() => Promise.resolve(covers)),
});

const deps = (f: Fakes | null, over: Partial<SuggestionsDeps> = {}): SuggestionsDeps => ({
  db: () => Promise.resolve(db.db),
  mailer: null,
  baseUrl: () => 'https://games.example',
  now: () => 5000,
  randomId: () => 'sug-bbbbbb',
  ...(f ? { art: f.art, files: f.files, covers: f.covers } : {}),
  ...over,
});

async function refusal(p: Promise<unknown>): Promise<[number, string]> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ApiError) return [err.status, err.message];
    throw err;
  }
  throw new Error('expected a refusal');
}

const rowOf = async (id: string) => (await db.db.select().from(games).where(eq(games.id, id)))[0];
const nothingStored = async () => expect(await db.db.select().from(games)).toEqual([]);
const add = (f: Fakes | null, art: unknown = PICK, over: Partial<SuggestionsDeps> = {}) =>
  addGame(deps(f, over), { game: 'Skull', name: 'Jess', details: DETAILS, art });

describe('addGame with a picked cover', () => {
  it("finds the cover among the game's editions, cuts it as framed, stores it, and records its path and hash", async () => {
    const f = fakes();
    await add(f);
    expect(f.covers).toHaveBeenCalledWith(92415, expect.any(AbortSignal));
    expect(f.art.locate).toHaveBeenCalledWith({ image: COVER.image }, expect.any(AbortSignal));
    expect(f.art.convert).toHaveBeenCalledWith(new Uint8Array([9, 9]), { zoom: 0.6, x: 0.25, y: 0.75 });
    const path = artPath('skull', HASH);
    expect(f.art.put).toHaveBeenCalledWith(path, WEBP, expect.any(AbortSignal));
    expect(await rowOf('skull')).toMatchObject({ artPath: path, artHash: HASH, bggId: 92415 });
    expect(f.files.del).not.toHaveBeenCalled();
  });

  it("saves the entry's main picture, asking for no covers, when no cover was picked (also with art: null)", async () => {
    const f = fakes();
    await addGame(deps(f), { game: 'Skull', name: 'Jess', details: DETAILS });
    await addGame(deps(f, { randomId: () => 'sug-cccccc' }), {
      game: 'Pandemic',
      name: 'Jess',
      details: DETAILS,
      art: null,
    });
    expect(f.covers).not.toHaveBeenCalled();
    expect(f.art.locate).toHaveBeenCalledWith({ item: 92415 }, expect.any(AbortSignal));
    const path = artPath('skull', HASH);
    expect(f.art.put).toHaveBeenCalledWith(path, WEBP, expect.any(AbortSignal));
    expect(await rowOf('skull')).toMatchObject({ artPath: path, artHash: HASH });
    expect(await rowOf('pandemic')).toMatchObject({ artPath: artPath('pandemic', HASH), artHash: HASH });
  });

  it.each([
    [
      'found',
      { locate: vi.fn(async () => Promise.reject(new ArtFailure('no picture (404)', { lasting: true }))) },
      'no picture (404)',
    ],
    ['fetched', { download: vi.fn(async () => Promise.reject(new ArtFailure('no answer'))) }, 'no answer'],
    ['saved', { put: vi.fn(async () => Promise.reject(new ArtFailure('the file store'))) }, 'the file store'],
  ])('refuses the add, storing nothing, when its main picture can not be %s', async (what, over, why) => {
    const f = fakes(over);
    const [status, message] = await refusal(addGame(deps(f), { game: 'Skull', name: 'Jess', details: DETAILS }));
    expect([status, message]).toEqual([
      502,
      `Skull wasn't saved: its box art couldn't be ${what} (${why}). Try again in a minute.`,
    ]);
    await nothingStored();
  });

  it('refuses the add, dropping the stored file, when the main picture ran past its deadline', async () => {
    const controller = new AbortController();
    const f = fakes({
      deadline: () => controller.signal,
      put: vi.fn(() => {
        controller.abort();

        return Promise.resolve();
      }),
    });
    const [status, message] = await refusal(addGame(deps(f), { game: 'Skull', name: 'Jess', details: DETAILS }));
    expect([status, message]).toEqual([502, "Skull wasn't saved: its box art took too long. Try again in a minute."]);
    await nothingStored();
    expect(f.files.del).toHaveBeenCalledWith([artPath('skull', HASH)]);
  });

  it('lets a fault of ours through, such as a refused store token, storing nothing', async () => {
    const f = fakes({ put: vi.fn(async () => Promise.reject(new Error('refused'))) });
    const thrown = await addGame(deps(f), { game: 'Skull', name: 'Jess', details: DETAILS }).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(ApiError);
    await nothingStored();
  });

  it('adds a game without art, asking for none, when it has no BoardGameGeek entry or there is no store', async () => {
    const f = fakes();
    await addGame(deps(f), { game: 'Skull', name: 'Jess', details: { ...DETAILS, bggId: undefined } });
    await addGame(deps(null, { randomId: () => 'sug-cccccc' }), { game: 'Pandemic', name: 'Jess', details: DETAILS });
    expect(f.art.locate).not.toHaveBeenCalled();
    expect(await rowOf('skull')).toMatchObject({ artPath: null });
    expect(await rowOf('pandemic')).toMatchObject({ artPath: null });
  });

  it("saves the entry's main picture too when an approval picks no cover", async () => {
    const f = fakes();
    await seed(db.db, { suggestionRows: [pendingRow({ id: 'sug-dddddd', gameName: 'Skull' })] });
    await decideSuggestion(deps(f), { id: 'sug-dddddd', decision: 'approve', details: DETAILS });
    expect(await rowOf('skull')).toMatchObject({ artPath: artPath('skull', HASH), artHash: HASH });
  });

  it.each([['a cover that is not one of its editions', { ...PICK, imageId: 99 }]])(
    'refuses %s with a 400, storing nothing',
    async (_what, pick) => {
      const f = fakes();
      const [status, message] = await refusal(add(f, pick));
      expect([status, message]).toEqual([400, "that cover is not one of Skull's English editions on BoardGameGeek"]);
      expect(f.art.put).not.toHaveBeenCalled();
      await nothingStored();
    },
  );

  it.each([
    ['zoom out of range', { ...PICK, zoom: 1.5 }],
    ['a missing field', { imageId: 77, zoom: 0.5, x: 0.5 }],
    ['an unknown field', { ...PICK, extra: true }],
    ['an image id of 0', { ...PICK, imageId: 0 }],
  ])('refuses %s with a 400 before asking anyone', async (_what, pick) => {
    const f = fakes();
    expect((await refusal(add(f, pick)))[0]).toBe(400);
    expect(f.covers).not.toHaveBeenCalled();
    await nothingStored();
  });

  it('refuses a pick for a game with no BoardGameGeek entry', async () => {
    const f = fakes();
    const [status] = await refusal(addGame(deps(f), { game: 'Skull', name: 'Jess', details: null, art: PICK }));
    expect(status).toBe(400);
    expect(f.art.put).not.toHaveBeenCalled();
  });

  it('answers 503 at once, storing nothing, where there is no file store', async () => {
    const [status, message] = await refusal(add(null));
    expect([status, message]).toEqual([503, "Skull wasn't saved: this deployment has no file store for box art"]);
    await nothingStored();
  });

  it.each<[string, CoversResult]>([
    ['unavailable', { outcome: 'unavailable' }],
    ['refused', { outcome: 'refused', status: 403 }],
    ['no-token', { outcome: 'no-token' }],
  ])("answers 502 when BoardGameGeek's covers are %s, storing nothing", async (_outcome, covers) => {
    const f = fakes({}, covers);
    const [status, message] = await refusal(add(f));
    expect([status, message]).toEqual([
      502,
      "Skull wasn't saved: BoardGameGeek's covers couldn't be checked. Try again in a minute.",
    ]);
    expect(f.art.put).not.toHaveBeenCalled();
    await nothingStored();
  });

  it('refuses a pick when the game has no English edition with a picture', async () => {
    const f = fakes({}, { outcome: 'none' });
    expect((await refusal(add(f)))[0]).toBe(400);
  });

  it.each([
    ['found', 'locate'],
    ['fetched', 'download'],
    ['cut', 'convert'],
    ['saved', 'put'],
  ] as const)('answers 502, adding nothing, when the cover cannot be %s', async (what, step) => {
    const f = fakes({ [step]: vi.fn(async () => Promise.reject(new ArtFailure('no answer'))) });
    expect(await refusal(add(f))).toEqual([
      502,
      `Skull wasn't saved: its box art couldn't be ${what} (no answer). Try again in a minute.`,
    ]);
    await nothingStored();
    // Never BoardGameGeek's main image instead of the one picked.
    expect(vi.mocked(f.art.locate).mock.calls.every(([source]) => 'image' in source)).toBe(true);
  });

  it('answers 502 and drops the file when the deadline passed before the write, in production', async () => {
    const aborted = new AbortController();
    const f = fakes({
      deadline: () => aborted.signal,
      put: vi.fn(() => {
        aborted.abort();

        return Promise.resolve();
      }),
    });
    expect((await refusal(add(f)))[0]).toBe(502);
    await nothingStored();
    expect(f.files.del).toHaveBeenCalledWith([artPath('skull', HASH)]);
  });

  it('leaves the file alone where files are not deleted (a preview)', async () => {
    const aborted = new AbortController();
    const f = fakes({
      deadline: () => aborted.signal,
      put: vi.fn(() => {
        aborted.abort();

        return Promise.resolve();
      }),
    });
    expect((await refusal(add(f, PICK, { files: null })))[0]).toBe(502);
    expect(f.files.del).not.toHaveBeenCalled();
  });

  it('drops the file when the write fails, unless a game row names it already', async () => {
    const path = artPath('skull', HASH);
    await seed(db.db, { gameRows: [curated({ id: 'other', name: 'First', artPath: path, artHash: HASH })] });
    // The write fails, and the path is another game's: it stays.
    const failing = vi.spyOn(db.db, 'transaction').mockRejectedValueOnce(new Error('write failed'));
    const f = fakes();
    await expect(add(f)).rejects.toThrow('write failed');
    expect(f.art.put).toHaveBeenCalledWith(path, WEBP, expect.any(AbortSignal));
    expect(f.files.del).not.toHaveBeenCalled();
    // The same failure with no row naming the path drops it.
    await db.db.delete(games).where(eq(games.id, 'other'));
    failing.mockRejectedValueOnce(new Error('write failed'));
    const g = fakes();
    await expect(add(g)).rejects.toThrow('write failed');
    expect(g.files.del).toHaveBeenCalledWith([path]);
  });

  it('stores no file for a game whose own rows would be refused', async () => {
    const f = fakes();
    await expect(add(f, PICK, { randomId: () => 'not an id' })).rejects.toThrow();
    expect(f.art.put).not.toHaveBeenCalled();
  });
});

describe('decideSuggestion with a picked cover', () => {
  beforeEach(() => seed(db.db, { suggestionRows: [pendingRow()] }));
  const approve = (f: Fakes, art: unknown = PICK, d = deps(f)) =>
    decideSuggestion(d, { id: 'sug-aaaaaa', decision: 'approve', game: 'Wingspan', details: DETAILS, art });

  it("stores the art under the game's readable id", async () => {
    const f = fakes();
    await approve(f);
    expect(await rowOf('wingspan')).toMatchObject({ artPath: artPath('wingspan', HASH), artHash: HASH });
  });

  it('refuses a picked cover, as for an add, when the approval has no details to find it by', async () => {
    const f = fakes();
    const [status] = await refusal(
      decideSuggestion(deps(f), { id: 'sug-aaaaaa', decision: 'approve', game: 'Wingspan', details: null, art: PICK }),
    );
    expect(status).toBe(400);
    expect(f.art.put).not.toHaveBeenCalled();
  });

  it('refuses art with a denial', async () => {
    const f = fakes();
    const [status] = await refusal(decideSuggestion(deps(f), { id: 'sug-aaaaaa', decision: 'deny', art: PICK }));
    expect(status).toBe(400);
    expect(f.art.put).not.toHaveBeenCalled();
  });

  it('drops the file when the suggestion was decided meanwhile, and says so', async () => {
    const f = fakes();
    // Another tab denies it while the art is being stored: after the read, before the write.
    f.art.put = vi.fn(async () => {
      await db.db.update(suggestions).set({ status: 'denied', decidedAt: 1 }).where(eq(suggestions.id, 'sug-aaaaaa'));
    });
    const [status, message] = await refusal(approve(f));
    expect([status, message]).toEqual([409, 'Wingspan was already denied']);
    expect(f.files.del).toHaveBeenCalledWith([artPath('wingspan', HASH)]);
    await nothingStored();
  });
});

describe('editGame with a picked cover', () => {
  const OLD = artPath('seti', 'aaaaaaaaaaaa');
  beforeEach(() => seed(db.db, { gameRows: [curated({ bggId: 92415, artPath: OLD, artHash: 'aaaaaaaaaaaa' })] }));
  const edit = (f: Fakes, details: Record<string, unknown>, d = deps(f)) => editGame(d, { id: 'seti', details });

  it('replaces the art with the picked cover and deletes the old file after the commit', async () => {
    const f = fakes();
    await edit(f, { art: PICK });
    expect(await rowOf('seti')).toMatchObject({ artPath: artPath('seti', HASH), artHash: HASH });
    expect(f.files.del).toHaveBeenCalledWith([OLD]);
  });

  it('keeps the art as it is without a pick, even with a changed BoardGameGeek number or text', async () => {
    const f = fakes();
    const lookupById = vi.fn(() =>
      Promise.resolve({
        outcome: 'found' as const,
        details: {
          bggId: 453740,
          name: 'Container',
          min: 3,
          max: 5,
          mins: 90,
          desc: 'Ports.',
          kw: [],
          categories: [],
          mechanics: [],
          section: 'strategy' as const,
        },
      }),
    );
    await edit(f, { bgg: '453740', desc: 'New text.' }, deps(f, { lookupById }));
    expect(await rowOf('seti')).toMatchObject({ artPath: OLD, artHash: 'aaaaaaaaaaaa', bggId: 453740 });
    expect(f.covers).not.toHaveBeenCalled();
    expect(f.files.del).not.toHaveBeenCalled();
  });

  it("checks a pick against the new entry's editions when the number changes in the same save", async () => {
    const f = fakes();
    const lookupById = vi.fn(() =>
      Promise.resolve({
        outcome: 'found' as const,
        details: {
          bggId: 453740,
          name: 'Container',
          min: 3,
          max: 5,
          mins: 90,
          desc: '',
          kw: [],
          categories: [],
          mechanics: [],
          section: 'strategy' as const,
        },
      }),
    );
    await edit(f, { bgg: '453740', art: PICK }, deps(f, { lookupById }));
    expect(f.covers).toHaveBeenCalledWith(453740, expect.any(AbortSignal));
  });

  it('leaves the old art and file when the cover is refused or cannot be fetched', async () => {
    const f = fakes({ download: vi.fn(async () => Promise.reject(new ArtFailure('no answer'))) });
    expect((await refusal(edit(f, { art: PICK })))[0]).toBe(502);
    expect(await rowOf('seti')).toMatchObject({ artPath: OLD });
    expect(f.files.del).not.toHaveBeenCalled();
  });

  it('refuses, dropping the new file, when the game was removed meanwhile', async () => {
    const f = fakes();
    // Another tab removes it while the art is being stored.
    f.art.put = vi.fn(async () => {
      await db.db.delete(games).where(eq(games.id, 'seti'));
    });
    const [status] = await refusal(edit(f, { art: PICK }));
    expect(status).toBe(409);
    expect(f.files.del).toHaveBeenCalledWith([artPath('seti', HASH)]);
  });

  it('does not delete the old file when the cut is the same as before', async () => {
    await db.db
      .update(games)
      .set({ artPath: artPath('seti', HASH), artHash: HASH })
      .where(eq(games.id, 'seti'));
    const f = fakes();
    await edit(f, { art: PICK });
    expect(f.files.del).not.toHaveBeenCalled();
  });
});

describe('boxArtCovers', () => {
  it("answers the game's covers, or why there are none", async () => {
    const f = fakes();
    expect(await boxArtCovers(deps(f), 92415)).toEqual({ outcome: 'found', covers: [COVER, OTHER] });
    const g = fakes({}, { outcome: 'none' });
    expect(await boxArtCovers(deps(g), 92415)).toEqual({ outcome: 'none', covers: [] });
    expect(await boxArtCovers(deps(null), 92415)).toEqual({ outcome: 'unavailable', covers: [] });
  });

  it('reports a missing or refused token as an error the owner can fix, and a failure as unavailable', async () => {
    expect((await boxArtCovers(deps(fakes({}, { outcome: 'no-token' })), 1)).outcome).toBe('no-token');
    expect(reportError).toHaveBeenCalledWith('suggestions: BoardGameGeek covers skipped', expect.any(Error));
    expect((await boxArtCovers(deps(fakes({}, { outcome: 'refused', status: 401 })), 1)).outcome).toBe('refused');
    expect(reportError).toHaveBeenCalledWith('suggestions: BoardGameGeek covers refused', expect.any(Error));
    const f = fakes();
    f.covers.mockRejectedValue(new Error('boom'));
    expect(await boxArtCovers(deps(f), 1)).toEqual({ outcome: 'unavailable', covers: [] });
  });

  it.each([0, -1, 1.5, Number.NaN])('refuses %s as a BoardGameGeek id', async (id) => {
    expect((await refusal(boxArtCovers(deps(fakes()), id)))[0]).toBe(400);
  });
});
