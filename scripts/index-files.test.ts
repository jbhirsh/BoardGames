// @vitest-environment node
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import seed from '../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import { ENVIRONMENT_KEY, recordedEnvironment } from '../api/_db/connection.ts';
import { games, meta, rulebooks, rulebookText, subGames } from '../api/_db/schema.ts';
import { artPath, contentHash, subArtId } from '../api/_lib/blobFiles.ts';
import { fakeStore, type FakeStore } from '../src/__tests__/helpers/blobStore.ts';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import { prose } from '../src/__tests__/helpers/rulesProse.ts';
import { testDb, type TestDb } from '../src/__tests__/helpers/testDb.ts';
import { recordEnvironment } from './db.ts';
import { indexFiles, LEFT_OVER, parseArgs, run, type IndexDeps } from './index-files.ts';
import { loadDictionary, NOISE_OK } from './rules-text-quality.ts';

// The indexing run over a migrated test database, an in-memory store and a
// made-up extractor: a few of the seed's games, whose rulebooks and art the
// store is given.

const dictionary = loadDictionary(join(import.meta.dirname, '..', 'public', 'words'));
const COLLECTION = (seed.collection as CollectionGame[]).filter((g) => ['azul', 'catan', 'bananagrams'].includes(g.id));
const KEYS = COLLECTION.flatMap((g) => g.rulebooks.map((r) => r.key));
const bytes = (s: string) => new TextEncoder().encode(s);

let db: TestDb;
let store: FakeStore;
let lines: string[];
beforeEach(async () => {
  db = await testDb();
  await importCollection(db.db, COLLECTION);
  await recordEnvironment(db.db, 'preview');
  lines = [];
  store = fakeStore({
    ...Object.fromEntries(KEYS.map((key) => [`rules/${key}.pdf`, `pdf of ${key}`])),
    ...Object.fromEntries(
      COLLECTION.map((g) => [artPath(g.id, contentHash(bytes(`art of ${g.id}`))), `art of ${g.id}`]),
    ),
  });
});
afterEach(() => db.close());

/**
 * Each key's own made-up text, from its own seed, so no two share anything. A key the quality
 * check lists as noisy reads as noisy (broken words between the real ones), as in the store.
 */
const textOf = (key: string) => {
  const text = prose(2, 120, KEYS.indexOf(key) + 1);
  return key in NOISE_OK ? text.replace(/(\S+ \S+) /g, '$1 Settlem ') : text;
};
const extract: IndexDeps['extract'] = (_, key) => Promise.resolve(textOf(key));
const deps = (over: Partial<IndexDeps> = {}): IndexDeps => ({
  db: db.db,
  store,
  expected: 'preview',
  dictionary,
  extract,
  edge: () => Promise.resolve('#336699'),
  log: (l) => void lines.push(l),
  ...over,
});
const problemsOf = async (over?: Partial<IndexDeps>, game?: string) =>
  indexFiles(deps(over), { game }).then(
    () => [],
    (e: Error) =>
      e.message
        .split('\n')
        .slice(1)
        .map((l) => l.trim()),
  );

describe('indexFiles', () => {
  it('writes each rulebook’s size, hash and text and each game’s art path and hash', async () => {
    expect(await indexFiles(deps())).toEqual({ rulebooks: KEYS.length, art: COLLECTION.length });

    const azul = (await db.db.select().from(rulebooks).where(eq(rulebooks.key, 'azul')))[0];
    expect(azul).toMatchObject({ size: bytes('pdf of azul').length, hash: contentHash(bytes('pdf of azul')) });
    const text = (await db.db.select().from(rulebookText).where(eq(rulebookText.key, 'azul')))[0];
    expect(text.text).toBe(prose(2, 120, KEYS.indexOf('azul') + 1));
    const art = (await db.db.select().from(games).where(eq(games.id, 'azul')))[0];
    // The old image column is never rewritten.
    expect(art.image).toMatch(/^\/images\//);
    expect(art).toMatchObject({
      artPath: artPath('azul', contentHash(bytes('art of azul'))),
      artHash: contentHash(bytes('art of azul')),
      artEdge: '#336699',
    });
  });

  it('is safe to run again, and picks up a changed file', async () => {
    await indexFiles(deps());
    await indexFiles(deps());
    expect(await db.db.select().from(rulebookText)).toHaveLength(KEYS.length);

    store.files.set('rules/azul.pdf', { bytes: bytes('azul, corrected'), uploadedAt: 99 });
    await indexFiles(
      deps({ extract: (b, key) => (key === 'azul' ? Promise.resolve(prose(3, 120, 40)) : extract(b, key)) }),
    );
    const azul = (await db.db.select().from(rulebooks).where(eq(rulebooks.key, 'azul')))[0];
    expect(azul.hash).toBe(contentHash(bytes('azul, corrected')));
    expect((await db.db.select().from(rulebookText).where(eq(rulebookText.key, 'azul')))[0].text).toBe(
      prose(3, 120, 40),
    );
  });

  it('takes the newest of a game’s pictures', async () => {
    const newer = artPath('azul', contentHash(bytes('new art')));
    store.files.set(newer, { bytes: bytes('new art'), uploadedAt: 99 });
    await indexFiles(deps());
    expect((await db.db.select().from(games).where(eq(games.id, 'azul')))[0].artPath).toBe(newer);
  });

  it('reads a rulebook the site found under site/rules/, and refuses a file left at rules/', async () => {
    await db.db.update(rulebooks).set({ inSite: true }).where(eq(rulebooks.key, 'azul'));
    store.files.set('site/rules/azul.pdf', { bytes: bytes('azul, found by the site'), uploadedAt: 2 });

    expect(await problemsOf()).toEqual(["rules/azul.pdf is no rulebook's: " + LEFT_OVER]);

    store.files.delete('rules/azul.pdf');
    await indexFiles(deps());
    expect((await db.db.select().from(rulebooks).where(eq(rulebooks.key, 'azul')))[0].hash).toBe(
      contentHash(bytes('azul, found by the site')),
    );

    await db.db.update(rulebooks).set({ inSite: false }).where(eq(rulebooks.key, 'azul'));
    expect(await problemsOf()).toEqual(["rulebook azul: rules/azul.pdf isn't in the store"]);
  });

  it('leaves a site rulebook no row here names to the environment whose it is, and lists it', async () => {
    // A game moved on the site is in production's database alone, but its
    // rulebook is in the store both environments share: a preview run passes.
    store.files.set('site/rules/sprawl.pdf', { bytes: bytes('pdf of sprawl'), uploadedAt: 5 });

    expect(await indexFiles(deps())).toEqual({ rulebooks: KEYS.length, art: COLLECTION.length });
    expect(lines).toContain(
      "site/rules/sprawl.pdf: no rulebook here names it, so it is another environment's; left alone",
    );

    // The imported rulebooks' folder keeps its rule, and a misnamed file is refused in either.
    store.files.set('rules/sprawl.pdf', { bytes: bytes('pdf of sprawl'), uploadedAt: 5 });
    store.files.set('site/rules/notes.txt', { bytes: bytes('x'), uploadedAt: 5 });
    expect(await problemsOf()).toEqual([
      "rules/sprawl.pdf is no rulebook's: " + LEFT_OVER,
      "site/rules/notes.txt isn't named site/rules/<key>.pdf",
    ]);
  });

  it("records a game inside another's own box art on its row, and refuses one for a game that isn't inside it", async () => {
    const [inside] = await db.db.select().from(subGames).where(eq(subGames.gameId, 'catan'));
    const id = subArtId('catan', inside.slug);
    const path = artPath(id, contentHash(bytes('art of inside')));
    store.files.set(path, { bytes: bytes('art of inside'), uploadedAt: 5 });

    await indexFiles(deps());

    const row = (await db.db.select().from(subGames).where(eq(subGames.slug, inside.slug)))[0];
    expect(row).toMatchObject({ artPath: path, artHash: contentHash(bytes('art of inside')), artEdge: '#336699' });
    expect((await db.db.select().from(games).where(eq(games.id, 'catan')))[0].artPath).not.toBe(path);

    store.files.set(artPath('catan--ghost', contentHash(bytes('g'))), { bytes: bytes('g'), uploadedAt: 6 });
    expect(await problemsOf()).toEqual([
      'art/catan--ghost-' + contentHash(bytes('g')) + ".webp is no game's: " + LEFT_OVER,
    ]);
  });

  it('refuses a site rulebook no row names in production, whose database every site run writes', async () => {
    await db.db.update(meta).set({ value: 'production' }).where(eq(meta.key, ENVIRONMENT_KEY));
    store.files.set('site/rules/sprawl.pdf', { bytes: bytes('pdf of sprawl'), uploadedAt: 5 });

    expect(await problemsOf({ expected: 'production' })).toEqual([
      "site/rules/sprawl.pdf is no rulebook's: " + LEFT_OVER,
    ]);
    expect(await db.db.select().from(rulebookText)).toEqual([]);
  });

  it('writes nothing, and lists every rule broken, when files are missing, left over or misnamed', async () => {
    store.files.delete('rules/catan.pdf');
    store.files.set('rules/old-name.pdf', { bytes: bytes('x'), uploadedAt: 1 });
    store.files.set('rules/notes.txt', { bytes: bytes('x'), uploadedAt: 1 });
    store.files.delete(artPath('azul', contentHash(bytes('art of azul'))));
    store.files.set(artPath('ghost', contentHash(bytes('g'))), { bytes: bytes('g'), uploadedAt: 1 });
    store.files.set('art/azul-wrong.webp', { bytes: bytes('g'), uploadedAt: 1 });
    store.files.set(artPath('catan', 'ffffffffffff'), { bytes: bytes('not that'), uploadedAt: 99 });

    const lines = await problemsOf();

    expect(lines).toEqual(
      expect.arrayContaining([
        "rules/old-name.pdf is no rulebook's: " + LEFT_OVER,
        "rules/notes.txt isn't named rules/<key>.pdf",
        "rulebook catan: rules/catan.pdf isn't in the store",
        'art/ghost-' + contentHash(bytes('g')) + ".webp is no game's: " + LEFT_OVER,
        "art/azul-wrong.webp isn't named <game id>-<hash>.webp",
        "azul: Azul is in the collection but its box art isn't in the store; cut it (npm run box-art -- preview azul), upload it (npm run upload-files -- --art box-art), then index again",
        "art/catan-ffffffffffff.webp: its contents don't hash to the hash in its name",
      ]),
    );
    expect(await db.db.select().from(rulebookText)).toEqual([]);
    expect((await db.db.select().from(games).where(eq(games.id, 'catan')))[0].artPath).toBeNull();
  });

  it('fails on a garbled extraction before any row is written, naming the rulebook', async () => {
    const garbled = (b: Uint8Array, key: string) =>
      key === 'azul' ? Promise.resolve('[Page 1]\n' + 'zq xv '.repeat(200)) : extract(b, key);

    const lines = await problemsOf({ extract: garbled });

    expect(lines.join('\n')).toMatch(/rulebook azul: [\d.]+% dictionary words, under 75%/);
    expect(await db.db.select().from(rulebooks).where(eq(rulebooks.key, 'catan'))).toMatchObject([
      { size: null, hash: null },
    ]);
    expect(await db.db.select().from(rulebookText)).toEqual([]);
  });

  it('refuses a database that records another environment', async () => {
    await expect(indexFiles(deps({ expected: 'production' }))).rejects.toThrow(
      'a production deploy is pointed at the preview database',
    );
    expect(await recordedEnvironment(db.db)).toBe('preview');
    expect(await db.db.select().from(rulebookText)).toEqual([]);
  });
});

describe('indexFiles for one game', () => {
  const textOf = async (key: string) =>
    (await db.db.select().from(rulebookText).where(eq(rulebookText.key, key)))[0]?.text;

  beforeEach(async () => {
    await indexFiles(deps());
  });

  it("reads and writes only that game's rulebooks, not their PDFs nor the art of any other", async () => {
    store.files.set('rules/azul.pdf', { bytes: bytes('azul, corrected'), uploadedAt: 99 });
    store.files.set('rules/catan.pdf', { bytes: bytes('catan, corrected'), uploadedAt: 99 });
    // Problems elsewhere in the store are another run's to find.
    store.files.set('rules/old-name.pdf', { bytes: bytes('x'), uploadedAt: 1 });
    store.files.delete(artPath('bananagrams', contentHash(bytes('art of bananagrams'))));
    const read = vi.spyOn(store, 'read');
    const fresh = prose(3, 120, 40);

    expect(
      await indexFiles(deps({ extract: (b, key) => (key === 'azul' ? Promise.resolve(fresh) : extract(b, key)) }), {
        game: 'azul',
      }),
    ).toEqual({ rulebooks: 1, art: 0 });
    expect(read.mock.calls.map(([file]) => file.path)).toEqual(['rules/azul.pdf']);
    expect(await textOf('azul')).toBe(fresh);
    const catan = (await db.db.select().from(rulebooks).where(eq(rulebooks.key, 'catan')))[0];
    expect(catan.hash).toBe(contentHash(bytes('pdf of catan')));
  });

  it("holds its text to the quality check, and to sharing little with every other rulebook's stored text", async () => {
    const copied = (await textOf('catan'))!;
    expect(await problemsOf({ extract: () => Promise.resolve(copied) }, 'azul')).toEqual([
      expect.stringMatching(/^rulebooks azul and catan share \d+% of their text$/),
    ]);
    const garbled = () => Promise.resolve('[Page 1]\n' + 'zq xv '.repeat(200));
    expect((await problemsOf({ extract: garbled }, 'azul')).join('\n')).toMatch(
      /rulebook azul: [\d.]+% dictionary words/,
    );
    expect(await textOf('azul')).toBe(prose(2, 120, KEYS.indexOf('azul') + 1));
  });

  it('reads a rulebook the site found under site/rules/, refuses one missing, and refuses a game not in this database', async () => {
    await db.db.update(rulebooks).set({ inSite: true }).where(eq(rulebooks.key, 'azul'));
    expect(await problemsOf({}, 'azul')).toEqual(["rulebook azul: site/rules/azul.pdf isn't in the store"]);

    store.files.set('site/rules/azul.pdf', { bytes: bytes('azul from the site'), uploadedAt: 9 });
    await indexFiles(deps(), { game: 'azul' });
    const azul = (await db.db.select().from(rulebooks).where(eq(rulebooks.key, 'azul')))[0];
    expect(azul.hash).toBe(contentHash(bytes('azul from the site')));

    await expect(indexFiles(deps(), { game: 'sprawl' })).rejects.toThrow('no game sprawl in this database');
  });

  it('refuses a game with no rulebook, rather than report nothing indexed as done', async () => {
    await db.db.delete(rulebookText).where(eq(rulebookText.key, 'bananagrams'));
    await db.db.delete(rulebooks).where(eq(rulebooks.gameId, 'bananagrams'));

    await expect(indexFiles(deps(), { game: 'bananagrams' })).rejects.toThrow(
      'game bananagrams has no rulebook in this database, so there is nothing to index',
    );
  });
});

describe('a run with nothing new', () => {
  /** A store that counts the bytes it is asked to read. */
  const counting = () => {
    const reads: string[] = [];
    const counted = { ...store, read: (f: Parameters<typeof store.read>[0]) => (reads.push(f.path), store.read(f)) };
    return { reads, counted };
  };

  it('reads no file the database already records, and still checks the others against its text', async () => {
    await indexFiles(deps());
    const { reads, counted } = counting();

    expect(await indexFiles(deps({ store: counted }))).toEqual({ rulebooks: 0, art: 0 });
    expect(reads).toEqual([]);
    expect(lines).toContain(`${KEYS.length} rulebook(s) unchanged since they were indexed; not read.`);
  });

  it('reads a rulebook whose size in the store is not the one recorded, and one with no hash', async () => {
    await indexFiles(deps());
    store.files.set('rules/azul.pdf', { bytes: bytes('a longer pdf of azul'), uploadedAt: 99 });
    await db.db.update(rulebooks).set({ hash: null }).where(eq(rulebooks.key, 'catan'));
    const { reads, counted } = counting();

    expect((await indexFiles(deps({ store: counted }))).rulebooks).toBe(2);
    expect(reads.sort()).toEqual(['rules/azul.pdf', 'rules/catan.pdf']);
  });

  it('reads a picture whose game records another path, and a game never given an edge colour', async () => {
    await indexFiles(deps());
    await db.db.update(games).set({ artEdge: null }).where(eq(games.id, 'azul'));
    const { reads, counted } = counting();

    expect((await indexFiles(deps({ store: counted }))).art).toBe(1);
    expect(reads).toEqual([artPath('azul', contentHash(bytes('art of azul')))]);
  });

  it('on a dry run says what it would read, with the problems it found, and reads and writes nothing', async () => {
    await indexFiles(deps());
    store.files.set('rules/azul.pdf', { bytes: bytes('a longer pdf of azul'), uploadedAt: 99 });
    store.files.set('rules/stray.pdf', { bytes: bytes('x'), uploadedAt: 100 });
    await db.db.update(games).set({ artEdge: null }).where(eq(games.id, 'catan'));
    const before = await db.db.select().from(rulebooks);
    const { reads, counted } = counting();

    expect(await indexFiles(deps({ store: counted }), { dryRun: true })).toEqual({ rulebooks: 0, art: 0 });
    expect(reads).toEqual([]);
    expect(lines).toContain(`would read rules/azul.pdf (${bytes('a longer pdf of azul').length} bytes)`);
    expect(lines).toContain(
      `would read ${artPath('catan', contentHash(bytes('art of catan')))} (${bytes('art of catan').length} bytes)`,
    );
    expect(lines.some((l) => l.startsWith('problem: rules/stray.pdf is no rulebook'))).toBe(true);
    expect(await db.db.select().from(rulebooks)).toEqual(before);
  });

  it('always reads the rulebooks of the game it is asked for', async () => {
    await indexFiles(deps());
    const { reads, counted } = counting();

    await indexFiles(deps({ store: counted }), { game: 'azul' });
    expect(reads).toEqual(['rules/azul.pdf']);
  });
});

describe('run', () => {
  it('refuses a name before it opens anything or reads the store', async () => {
    await expect(run({ BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_abc_def' }, ['staging'])).rejects.toThrow(
      'no database belongs to "staging"',
    );
  });

  it('takes a game id only in a game id’s shape, and nothing else', async () => {
    for (const args of [
      ['preview', '--game'],
      ['preview', '--game', '../x'],
      ['preview', '--game', 'Azul; drop'],
    ]) {
      await expect(run({}, args)).rejects.toThrow('--game needs a game id: lowercase letters, digits and dashes');
    }
    await expect(run({}, ['preview', '--all'])).rejects.toThrow('unknown argument "--all"');
    await expect(run({}, ['preview', 'preview'])).rejects.toThrow('unknown argument "preview"');
    expect(parseArgs(['production', '--game', 'sprawl'])).toEqual({ names: ['production'], game: 'sprawl' });
    expect(parseArgs(['preview', 'production'])).toEqual({ names: ['preview', 'production'] });
    expect(parseArgs(['preview', '--dry-run'])).toEqual({ names: ['preview'], dryRun: true });
    expect(parseArgs(['--game', 'sprawl'])).toEqual({ names: [], game: 'sprawl' });
  });

  it('indexes the development database named by DEV_DB_PATH, through the store the token belongs to', async () => {
    await expect(run({ DEV_DB_PATH: db.path }, [], () => {})).rejects.toThrow('BLOB_READ_WRITE_TOKEN is not set');
  });
});
