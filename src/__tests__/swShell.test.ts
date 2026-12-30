// @vitest-environment node
import { rejectWith } from './helpers/thrown';
import { describe, it, expect, vi } from 'vitest';
import {
  activate,
  ASSETS,
  filesIn,
  GAMES,
  healReader,
  install,
  isReaderMessage,
  legacyKey,
  pruneFiles,
  pruneShells,
  READER_MESSAGE,
  readerSaved,
  RULEBOOK_VERSION,
  RULEBOOKS,
  SAVE_MESSAGE,
  saveArt,
  savedFiles,
  savedRulebook,
  saveReader,
  saveRulebook,
  saver,
  type Build,
  type Files,
  type SaveReply,
} from '../sw/shell';
import { GAMES_KEY } from '../utils/offline';

const ORIGIN = 'https://game-room.example';
const STORE = 'https://store1.public.blob.vercel-storage.com';
/** A request's address in full, the cache's key. */
const urlOf = (request: RequestInfo | URL) =>
  new URL(typeof request === 'object' && 'url' in request ? request.url : String(request), ORIGIN).href;
/** An address as a test names it: a path on this site, or the full address of another host's. */
const shown = (href: string) => (new URL(href).origin === ORIGIN ? href.slice(ORIGIN.length) : href);

/** What the fake network answers, by path; empty when offline. */
type Network = Map<string, string>;

/** A Cache and CacheStorage over Maps, fetching from `network` as Cache.addAll does: all or nothing. */
class FakeCache {
  entries = new Map<string, Response>();
  network: () => Network;
  constructor(network: () => Network) {
    this.network = network;
  }
  match(request: RequestInfo | URL) {
    return Promise.resolve(this.entries.get(urlOf(request))?.clone());
  }
  put(request: RequestInfo | URL, response: Response) {
    this.entries.set(urlOf(request), response);

    return Promise.resolve();
  }
  delete(request: RequestInfo | URL) {
    return Promise.resolve(this.entries.delete(urlOf(request)));
  }
  keys() {
    return Promise.resolve([...this.entries.keys()].map((url) => ({ url }) as Request));
  }
  addAll(requests: string[]) {
    const network = this.network();
    const missing = requests.filter((path) => !network.has(path));
    if (missing.length) return Promise.reject(new TypeError(`Failed to fetch ${missing.join(', ')}`));
    for (const path of requests) this.entries.set(urlOf(path), new Response(network.get(path)));

    return Promise.resolve();
  }
}

class FakeCaches {
  caches = new Map<string, FakeCache>();
  network: Network = new Map();
  open(name: string) {
    if (!this.caches.has(name)) this.caches.set(name, new FakeCache(() => this.network));
    return Promise.resolve(this.caches.get(name)!);
  }
  keys() {
    return Promise.resolve([...this.caches.keys()]);
  }
  delete(name: string) {
    return Promise.resolve(this.caches.delete(name));
  }
  has(name: string) {
    return Promise.resolve(this.caches.has(name));
  }
  async match(request: RequestInfo | URL, options?: { cacheName?: string }) {
    for (const [name, cache] of this.caches) {
      if (options?.cacheName !== undefined && options.cacheName !== name) continue;
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    return undefined;
  }
  /** The addresses in cache `name`, sorted (a path for this site's own), or null if there is none. */
  paths(name: string) {
    const cache = this.caches.get(name);
    return cache ? [...cache.entries.keys()].map(shown).sort() : null;
  }
  /** Saves a rulebook as sw.ts does, marked with `hash`, or the hash the games answer gives it. */
  async saveRulebook(path: string, hash = FILES.rulebooks[ORIGIN + path]) {
    await (await this.open(RULEBOOKS)).put(path, new Response('%PDF-', { headers: { [RULEBOOK_VERSION]: hash } }));
  }
}

const storage = (fake: FakeCaches) => fake as unknown as CacheStorage;

function build(version: string, worker: string): Build {
  return {
    shell: `gameroom-shell-${version}`,
    precache: [`/assets/index-${version}.js`, '/words/enable.txt'],
    reader: [`/assets/${worker}.js`, '/pdfjs/wasm/openjpeg.wasm'],
  };
}

/**
 * What the saved answer names (#384): Azul and Catan PDFs on this origin.
 * Box art is in the store, collection and wishlist.
 */
const ANSWER = {
  data: {
    games: {
      collection: [
        {
          art: { url: `${STORE}/art/azul-aaaaaaaaaaaa.webp`, hash: 'aaaaaaaaaaaa' },
          rulebooks: [{ url: '/rules/azul.pdf', hash: 'azul1' }],
        },
        {
          art: { url: `${STORE}/art/catan-bbbbbbbbbbbb.webp`, hash: 'bbbbbbbbbbbb' },
          rulebooks: [{ url: '/rules/catan.pdf', hash: 'catan1' }],
        },
      ],
      wishlist: [{ art: { url: `${STORE}/art/ark-nova-cccccccccccc.webp`, hash: 'cccccccccccc' } }],
    },
  },
};
const FILES = filesIn(ANSWER, ORIGIN)!;
const files = () => Promise.resolve(FILES);

// Two builds: B ships a new pdf.js worker.
const A = build('a', 'worker-a');
const B = build('b', 'worker-b');

/** A network serving `builds`' files. */
function online(fake: FakeCaches, ...builds: Build[]) {
  fake.network = new Map(['/', ...builds.flatMap((b) => [...b.precache, ...b.reader])].map((path) => [path, path]));
}
const offline = (fake: FakeCaches) => {
  fake.network = new Map();
};

describe('install', () => {
  it('saves the app, without the reader, for a visitor with no rulebook saved', async () => {
    const fake = new FakeCaches();
    online(fake, A);
    await install(A, storage(fake));
    expect(fake.paths(A.shell)).toEqual(['/', '/assets/index-a.js', '/words/enable.txt']);
  });

  it('saves the reader too once a rulebook is saved', async () => {
    const fake = new FakeCaches();
    online(fake, B);
    await fake.saveRulebook('/rules/azul.pdf');
    await install(B, storage(fake));
    expect(fake.paths(B.shell)).toEqual([
      '/',
      '/assets/index-b.js',
      '/assets/worker-b.js',
      '/pdfjs/wasm/openjpeg.wasm',
      '/words/enable.txt',
    ]);
  });
});

describe('saveReader', () => {
  it("fetches only the reader's files the shell lacks", async () => {
    const fake = new FakeCaches();
    const shell = await fake.open(A.shell);
    await shell.put('/assets/worker-a.js', new Response('saved'));
    // Only the decoder is on the network: had the worker been fetched again, addAll would fail.
    fake.network = new Map([['/pdfjs/wasm/openjpeg.wasm', 'decoder']]);
    await saveReader(A, storage(fake));
    expect(await readerSaved(A, storage(fake))).toBe(true);
    expect(await (await shell.match('/assets/worker-a.js'))!.text()).toBe('saved');
  });
});

describe('an update', () => {
  it("(d) a rulebook saved under A: B installs with the reader, and A's shell goes", async () => {
    const fake = new FakeCaches();
    online(fake, A);
    await install(A, storage(fake));
    await activate(A, storage(fake), FILES);
    await fake.saveRulebook('/rules/azul.pdf');
    await saveReader(A, storage(fake));

    online(fake, B);
    await install(B, storage(fake));
    offline(fake);
    await activate(B, storage(fake), FILES);

    expect(await readerSaved(B, storage(fake))).toBe(true);
    expect(await fake.keys()).not.toContain(A.shell);
    expect(fake.paths(RULEBOOKS)).toEqual(['/rules/azul.pdf']);
  });

  it("(a) a first rulebook saved while A still runs: B activating offline keeps A's shell for its reader, then heals", async () => {
    const fake = new FakeCaches();
    online(fake, A);
    await install(A, storage(fake));
    await activate(A, storage(fake), FILES);
    // B installs with no rulebook saved, so without the reader.
    online(fake, A, B);
    await install(B, storage(fake));
    // A still runs the tab: the first rulebook fills A's reader.
    await fake.saveRulebook('/rules/azul.pdf');
    await saveReader(A, storage(fake));
    expect(await fake.keys()).toContain(B.shell);

    // The tab closes and B activates, offline.
    offline(fake);
    await activate(B, storage(fake), FILES);
    await expect(healReader(B, storage(fake))).rejects.toThrow();
    // Nothing the saved rulebook needs is gone: A's reader answers from its shell.
    expect(await readerSaved(B, storage(fake))).toBe(false);
    expect(await fake.keys()).toContain(A.shell);
    expect(await fake.match('/assets/worker-a.js')).toBeDefined();
    // B asks for its own uncached pdf.js worker, so saved books can't draw
    // until online. Hence B is told of the save while waiting (below).
    expect(await fake.match('/assets/worker-b.js')).toBeUndefined();

    // Pruning again changes nothing while B's reader is incomplete.
    await pruneShells(B, storage(fake));
    expect(await fake.keys()).toContain(A.shell);

    // Back online, opening the saved rulebook completes B's reader, and A's shell can go.
    online(fake, B);
    await healReader(B, storage(fake));
    expect(await readerSaved(B, storage(fake))).toBe(true);
    await pruneShells(B, storage(fake));
    expect(await fake.keys()).not.toContain(A.shell);
  });

  it('(a) B, waiting, told of the first rulebook A saves, completes its reader then, so it has all it asks for activating offline', async () => {
    const fake = new FakeCaches();
    online(fake, A);
    await install(A, storage(fake));
    await activate(A, storage(fake), FILES);
    online(fake, A, B);
    await install(B, storage(fake));
    expect(await readerSaved(B, storage(fake))).toBe(false);

    // A saves the first rulebook and tells B, which heals (sw.ts: tellNewer, then B's message handler).
    const told: string[] = [];
    const saving = saver(
      { build: A, caches: storage(fake), fetcher: () => Promise.resolve(new Response('%PDF')), files, origin: ORIGIN },
      { saved: (path) => told.push(path) },
    );
    expect(await saving.save('/rules/azul.pdf')).toBe('saved');
    expect(told).toEqual(['/rules/azul.pdf']);
    await healReader(B, storage(fake));
    expect(await readerSaved(B, storage(fake))).toBe(true);

    offline(fake);
    await activate(B, storage(fake), FILES);
    for (const path of B.reader) expect(await fake.match(path)).toBeDefined();
    expect(await fake.keys()).not.toContain(A.shell);
  });

  it("(a) online, B activating then healing ends with B's reader and A's shell gone", async () => {
    const fake = new FakeCaches();
    online(fake, A, B);
    await install(A, storage(fake));
    await install(B, storage(fake));
    await fake.saveRulebook('/rules/catan.pdf');
    await saveReader(A, storage(fake));
    await activate(B, storage(fake), FILES);
    expect(await fake.keys()).toContain(A.shell);
    await healReader(B, storage(fake));
    expect(fake.paths(B.shell)).toContain('/assets/worker-b.js');
    await pruneShells(B, storage(fake));
    expect(await fake.keys()).not.toContain(A.shell);
  });

  it('lets older shells go at once when no rulebook is saved, and heals nothing', async () => {
    const fake = new FakeCaches();
    online(fake, A, B);
    await install(A, storage(fake));
    await install(B, storage(fake));
    await activate(B, storage(fake), FILES);
    expect(await fake.keys()).not.toContain(A.shell);
    await healReader(B, storage(fake));
    expect(await readerSaved(B, storage(fake))).toBe(false);
  });

  it('drops saved rulebooks whose file changed, and the old code and pdf.js files fetched along the way', async () => {
    const fake = new FakeCaches();
    online(fake, B);
    await install(B, storage(fake));
    await fake.saveRulebook('/rules/azul.pdf');
    await (
      await fake.open(RULEBOOKS)
    ).put('/rules/catan.pdf', new Response('%PDF-', { headers: { [RULEBOOK_VERSION]: 'catan0' } }));
    const assets = await fake.open(ASSETS);
    for (const path of [
      '/assets/later-a.js',
      '/pdfjs/wasm/openjpeg_nowasm_fallback.js',
      '/pdfjs/standard_fonts/FoxitSymbol.pfb',
      '/images/assets/shelf.webp',
      '/images/wishlist/ark-nova.jpg',
    ]) {
      await assets.put(path, new Response(path));
    }
    await activate(B, storage(fake), FILES);
    expect(fake.paths(RULEBOOKS)).toEqual(['/rules/azul.pdf']);
    // The art the site served itself before the files moved goes too: the answer names the store's.
    expect(fake.paths(ASSETS)).toEqual([]);
  });

  it('prunes nothing for the new worker over an answer saved before this change, which has no hashes', async () => {
    const fake = new FakeCaches();
    online(fake, B);
    await install(B, storage(fake));
    const before = {
      data: { games: { collection: [{ id: 'azul', image: '/images/azul.webp', rulebooks: [{ key: 'azul' }] }] } },
    };
    await (await fake.open(GAMES)).put(GAMES_KEY, new Response(JSON.stringify(before)));
    await fake.saveRulebook('/rules/azul.pdf', 'saved-by-the-old-build');
    await fake.saveRulebook('/rules/catan.pdf', 'saved-by-the-old-build');
    await (
      await fake.open(ASSETS)
    ).put('/images/wishlist/ark-nova.jpg', new Response('art', { headers: { 'X-Art-Version': 'ark1' } }));
    await activate(B, storage(fake), await savedFiles(storage(fake), ORIGIN));
    expect(fake.paths(RULEBOOKS)).toEqual(['/rules/azul.pdf', '/rules/catan.pdf']);
    expect(fake.paths(ASSETS)).toEqual(['/images/wishlist/ark-nova.jpg']);
  });

  it('keeps every saved rulebook, and all art, while no saved answer names a hash to compare with', async () => {
    const fake = new FakeCaches();
    online(fake, B);
    await install(B, storage(fake));
    await fake.saveRulebook('/rules/catan.pdf', 'old-hash');
    await (await fake.open(ASSETS)).put('/images/catan.webp', new Response('art'));
    await activate(B, storage(fake), null);
    expect(fake.paths(RULEBOOKS)).toEqual(['/rules/catan.pdf']);
    expect(fake.paths(ASSETS)).toEqual(['/images/catan.webp']);
  });

  it('drops a saved rulebook the answer gives a different hash, and the older shell', async () => {
    const fake = new FakeCaches();
    online(fake, A, B);
    await install(A, storage(fake));
    await install(B, storage(fake));
    await (
      await fake.open(RULEBOOKS)
    ).put('/rules/azul.pdf', new Response('%PDF-', { headers: { [RULEBOOK_VERSION]: 'azul0' } }));
    await activate(B, storage(fake), FILES);
    expect(fake.paths(RULEBOOKS)).toEqual([]);
    expect(await fake.keys()).not.toContain(A.shell);
  });

  it('keeps a saved rulebook the answer has no hash for, beside one it gives a different hash: a partly indexed answer', async () => {
    const fake = new FakeCaches();
    online(fake, B);
    await install(B, storage(fake));
    // The answer hashes Azul only; Catan's file isn't indexed yet.
    const partly = filesIn(
      {
        data: {
          games: {
            collection: [
              {
                rulebooks: [
                  { url: '/rules/azul.pdf', hash: 'azul1' },
                  { url: '/rules/catan.pdf', hash: null },
                ],
              },
            ],
          },
        },
      },
      ORIGIN,
    )!;
    await fake.saveRulebook('/rules/azul.pdf', 'azul0');
    await fake.saveRulebook('/rules/catan.pdf', 'catan-saved');
    await fake.saveRulebook('/rules/elsewhere.pdf', 'saved');
    await activate(B, storage(fake), partly);
    expect(fake.paths(RULEBOOKS)).toEqual(['/rules/catan.pdf', '/rules/elsewhere.pdf']);
  });
});

describe('box art in storage', () => {
  const ARK = `${STORE}/art/ark-nova-cccccccccccc.webp`;
  const AZUL_ART = `${STORE}/art/azul-aaaaaaaaaaaa.webp`;
  const CATAN_ART = `${STORE}/art/catan-bbbbbbbbbbbb.webp`;

  /** A fetcher serving each address in `have`, counting what it was asked for. */
  const serving = (have: string[]) => {
    const asked: string[] = [];
    const fetcher = (url: string) => {
      asked.push(url);
      return Promise.resolve(have.includes(url) ? new Response(`art ${url}`) : new Response('gone', { status: 404 }));
    };
    return { asked, fetcher };
  };

  it('saves every picture the answer names, once, fetched as it is asked for', async () => {
    const fake = new FakeCaches();
    const { asked, fetcher } = serving([AZUL_ART, CATAN_ART, ARK]);
    await saveArt(FILES, storage(fake), fetcher);
    expect(asked.sort()).toEqual([ARK, AZUL_ART, CATAN_ART].sort());
    expect(fake.paths(ASSETS)).toEqual([ARK, AZUL_ART, CATAN_ART].sort());
    expect(await (await (await fake.open(ASSETS)).match(AZUL_ART))!.text()).toBe(`art ${AZUL_ART}`);
    // Saved already, a picture is not fetched again: its address names its contents.
    asked.length = 0;
    await saveArt(FILES, storage(fake), fetcher);
    expect(asked).toEqual([]);
  });

  it('leaves one it cannot have for the next answer, saving the rest', async () => {
    const fake = new FakeCaches();
    const { fetcher } = serving([AZUL_ART, ARK]);
    await saveArt(FILES, storage(fake), fetcher);
    expect(fake.paths(ASSETS)).toEqual([ARK, AZUL_ART].sort());
    const failing = () => {
      return Promise.reject(new TypeError('Failed to fetch'));
    };
    await expect(saveArt(FILES, storage(fake), failing)).resolves.toBeUndefined();
  });

  it('clears the art the answer no longer names, and what the site served itself before, and keeps other files', async () => {
    const fake = new FakeCaches();
    const assets = await fake.open(ASSETS);
    for (const path of [AZUL_ART, `${STORE}/art/azul-oldhash00000.webp`, '/images/azul.webp', '/assets/later.js']) {
      await assets.put(path, new Response(path));
    }
    await saveArt(FILES, storage(fake), () => Promise.resolve(new Response('art')));
    expect(fake.paths(ASSETS)).toEqual([ARK, AZUL_ART, CATAN_ART, '/assets/later.js'].sort());
  });
});

describe('the files an answer names', () => {
  it('reads each rulebook and picture the answer gives a hash, by address and by path', () => {
    expect(FILES.rulebooks).toEqual({ [`${ORIGIN}/rules/azul.pdf`]: 'azul1', [`${ORIGIN}/rules/catan.pdf`]: 'catan1' });
    expect(Object.keys(FILES.art)).toHaveLength(3);
    expect(FILES.rulebookPaths).toEqual(
      new Map([
        ['/rules/azul.pdf', 'azul1'],
        ['/rules/catan.pdf', 'catan1'],
      ]),
    );
    expect([...FILES.artPaths].sort()).toEqual([
      '/art/ark-nova-cccccccccccc.webp',
      '/art/azul-aaaaaaaaaaaa.webp',
      '/art/catan-bbbbbbbbbbbb.webp',
    ]);
    // An address on the store and the same path on this site are one rulebook.
    expect(
      filesIn(
        { data: { games: { collection: [{ rulebooks: [{ url: `${STORE}/rules/x.pdf`, hash: 'h' }] }] } } },
        ORIGIN,
      )!.rulebookPaths.get('/rules/x.pdf'),
    ).toBe('h');
  });

  it('is none for an answer that names no hash: one saved before the files moved, or before they were indexed', () => {
    const before = {
      data: { games: { collection: [{ image: '/images/a.webp', rulebooks: [{ key: 'a' }] }], wishlist: [] } },
    };
    const unindexed = {
      data: {
        games: { collection: [{ art: null, rulebooks: [{ url: null, size: null, hash: null }] }], wishlist: [] },
      },
    };
    for (const answer of [
      before,
      unindexed,
      { data: { games: { wishlist: [] } } },
      { data: null },
      null,
      'x',
      7,
      [],
      {},
    ]) {
      expect(filesIn(answer, ORIGIN)).toBeNull();
    }
  });

  it('takes nothing from a malformed entry, and the rest of the answer', () => {
    const answer = {
      data: {
        games: {
          collection: [
            null,
            7,
            {
              art: { url: 1, hash: 'h' },
              rulebooks: [
                null,
                { url: '/rules/ok.pdf', hash: 'ok' },
                { url: '', hash: 'x' },
                { url: '/rules/nohash.pdf' },
              ],
            },
            { art: 'x', rulebooks: 'none' },
          ],
          wishlist: 'none',
        },
      },
    };
    const files = filesIn(answer, ORIGIN)!;
    expect(files.rulebooks).toEqual({ [`${ORIGIN}/rules/ok.pdf`]: 'ok' });
    expect(files.art).toEqual({});
  });

  it("is read from the games answer the worker saved, and none where there is none or it can't be read", async () => {
    const fake = new FakeCaches();
    expect(await savedFiles(storage(fake), ORIGIN)).toBeNull();
    const games = await fake.open(GAMES);
    await games.put(GAMES_KEY, new Response('{broken'));
    expect(await savedFiles(storage(fake), ORIGIN)).toBeNull();
    await games.put(GAMES_KEY, new Response(JSON.stringify(ANSWER)));
    expect(await savedFiles(storage(fake), ORIGIN)).toEqual(FILES);
  });
});

describe('the worker’s answers about files, in the details', () => {
  it('reads the games answer from its own cache only', async () => {
    const fake = new FakeCaches();
    await (await fake.open(ASSETS)).put(GAMES_KEY, new Response(JSON.stringify(ANSWER)));
    expect(await savedFiles(storage(fake), ORIGIN)).toBeNull();
  });

  it('has files for an answer that names only box art, or only rulebooks', () => {
    const art = { data: { games: { collection: [{ art: { url: `${STORE}/art/x-aaaaaaaaaaaa.webp`, hash: 'a' } }] } } };
    const books = { data: { games: { collection: [{ rulebooks: [{ url: '/rules/x.pdf', hash: 'h' }] }] } } };
    expect(filesIn(art, ORIGIN)).toEqual({
      rulebooks: {},
      art: { [`${STORE}/art/x-aaaaaaaaaaaa.webp`]: 'a' },
      rulebookPaths: new Map(),
      artPaths: new Set(['/art/x-aaaaaaaaaaaa.webp']),
    });
    expect(filesIn(books, ORIGIN)).toEqual({
      rulebooks: { [`${ORIGIN}/rules/x.pdf`]: 'h' },
      art: {},
      rulebookPaths: new Map([['/rules/x.pdf', 'h']]),
      artPaths: new Set(),
    });
  });

  it('keeps an address that is no URL as it is, for a key and a path alike', () => {
    const answer = { data: { games: { collection: [{ rulebooks: [{ url: 'http://', hash: 'h' }] }] } } };
    const files = filesIn(answer, ORIGIN)!;
    expect(files.rulebooks).toEqual({ 'http://': 'h' });
    expect(files.rulebookPaths).toEqual(new Map([['http://', 'h']]));
    expect(legacyKey('http://', ORIGIN)).toBeNull();
  });

  it('drops a saved copy whose entry has gone by the time it is read', async () => {
    const fake = new FakeCaches();
    await fake.saveRulebook('/rules/azul.pdf');
    const rulebooks = await fake.open(RULEBOOKS);
    rulebooks.match = () => Promise.resolve(undefined);
    await pruneFiles(FILES, storage(fake));
    expect(fake.paths(RULEBOOKS)).toEqual([]);
  });

  it('clears only the old code and pdf.js files at the top of the site', async () => {
    const fake = new FakeCaches();
    online(fake, B);
    await install(B, storage(fake));
    const assets = await fake.open(ASSETS);
    for (const path of ['/assets/old.js', '/pdfjs/x.js', '/other/assets/keep.js', '/other/pdfjs/keep.js'])
      await assets.put(path, new Response(path));
    await activate(B, storage(fake), null);
    expect(fake.paths(ASSETS)).toEqual(['/other/assets/keep.js', '/other/pdfjs/keep.js']);
  });

  it('marks a rulebook with an empty hash when there is no answer to take one from', async () => {
    const fake = new FakeCaches();
    online(fake, A);
    await saveRulebook('/rules/new.pdf', {
      build: A,
      caches: storage(fake),
      fetcher: () => Promise.resolve(new Response('%PDF')),
      files: () => Promise.resolve(null),
      origin: ORIGIN,
    });
    expect((await (await fake.open(RULEBOOKS)).match('/rules/new.pdf'))!.headers.get(RULEBOOK_VERSION)).toBe('');
  });

  describe('the saver', () => {
    const noAnswer = () => Promise.resolve(null);
    const saverOver = (source: () => Promise<Files | null>, fetcher = () => Promise.resolve(new Response('%PDF'))) => {
      const fake = new FakeCaches();
      online(fake, A);
      const replies: SaveReply[] = [];
      return {
        replies,
        saving: saver({ build: A, caches: storage(fake), fetcher, files: source, origin: ORIGIN }),
        reply: (r: SaveReply) => void replies.push(r),
      };
    };

    it('answers nothing while no games answer names any file', async () => {
      const { saving, replies, reply } = saverOver(noAnswer);
      await saving.answer({ type: SAVE_MESSAGE, path: '/rules/catan.pdf', save: true }, reply);
      expect(replies).toEqual([]);
    });

    it('answers nothing to no message at all, nor to a path that is not a string', async () => {
      const numbered = { ...FILES, rulebooks: { ...FILES.rulebooks, [`${ORIGIN}/7`]: 'h' } };
      const { saving, replies, reply } = saverOver(() => Promise.resolve(numbered));
      await saving.answer(undefined, reply);
      await saving.answer({ type: SAVE_MESSAGE, path: 7, save: false }, reply);
      expect(replies).toEqual([]);
    });

    it('tells of a save that failed, but not one that ran out of room (#360)', async () => {
      const fake = new FakeCaches();
      online(fake, A);
      const told: string[] = [];
      const failing = (error: unknown) =>
        saver(
          {
            build: A,
            caches: storage(fake),
            fetcher: () => rejectWith(error),
            files: () => Promise.resolve(FILES),
            origin: ORIGIN,
          },
          { failed: (path) => told.push(path) },
        );
      expect(await failing(new TypeError('network')).save('/rules/catan.pdf')).toBe('failed');
      expect(told).toEqual(['/rules/catan.pdf']);
      expect(
        await failing(Object.assign(new Error('full'), { name: 'QuotaExceededError' })).save('/rules/azul.pdf'),
      ).toBe('full');
      expect(told).toEqual(['/rules/catan.pdf']);
    });

    it('fails a save whose error is nothing at all, rather than throwing from the handler', async () => {
      const { saving } = saverOver(files, () => rejectWith(null));
      expect(await saving.save('/rules/catan.pdf')).toBe('failed');
    });
  });
});

describe('a rulebook saved before the files moved to storage', () => {
  const OLD = '/rules/azul.pdf';
  const NEW = `${STORE}/rules/azul.pdf`;

  it('is found at the store address by its old path, and an address on this site has no other key', async () => {
    expect(legacyKey(NEW, ORIGIN)).toBe('/rules/azul.pdf');
    expect(legacyKey('/rules/azul.pdf', ORIGIN)).toBeNull();
    expect(legacyKey(`${ORIGIN}/rules/azul.pdf`, ORIGIN)).toBeNull();
    expect(legacyKey('http://[bad', ORIGIN)).toBeNull();
    expect(legacyKey('mailto:someone@example.com', ORIGIN)).toBeNull();
    const fake = new FakeCaches();
    await fake.saveRulebook(OLD, 'azul1');
    expect(await (await savedRulebook(NEW, ORIGIN, storage(fake)))!.text()).toBe('%PDF-');
    expect(await savedRulebook(`${STORE}/rules/catan.pdf`, ORIGIN, storage(fake))).toBeUndefined();
    // Saved under the store's address, it is found there first.
    await (await fake.open(RULEBOOKS)).put(NEW, new Response('new copy'));
    expect(await (await savedRulebook(NEW, ORIGIN, storage(fake)))!.text()).toBe('new copy');
  });

  it('is kept by the update when the answer gives the hash it was saved with, and dropped when it gives another', async () => {
    const stored = filesIn(
      { data: { games: { collection: [{ rulebooks: [{ url: NEW, hash: 'azul1' }] }] } } },
      ORIGIN,
    )!;
    const fake = new FakeCaches();
    await fake.saveRulebook(OLD, 'azul1');
    await pruneFiles(stored, storage(fake));
    expect(fake.paths(RULEBOOKS)).toEqual([OLD]);
    await fake.saveRulebook(OLD, 'azul-edited');
    await pruneFiles(stored, storage(fake));
    expect(fake.paths(RULEBOOKS)).toEqual([]);
  });

  it('is asked after, and saved again no more, when the answer names the store address', async () => {
    const stored: Files = filesIn(
      { data: { games: { collection: [{ rulebooks: [{ url: NEW, hash: 'azul1' }] }] } } },
      ORIGIN,
    )!;
    const fake = new FakeCaches();
    await fake.saveRulebook(OLD, 'azul1');
    const replies: SaveReply[] = [];
    const fetched: string[] = [];
    const saving = saver({
      build: A,
      caches: storage(fake),
      fetcher: (url) => Promise.resolve((fetched.push(url), new Response('%PDF'))),
      files: () => Promise.resolve(stored),
      origin: ORIGIN,
    });
    await saving.answer({ type: SAVE_MESSAGE, path: NEW, save: true }, (r) => replies.push(r));
    expect(replies).toEqual([{ path: NEW, state: 'saved' }]);
    expect(fetched).toEqual([]);
  });

  it('is marked, saved again at the store address, with the hash the answer gives it', async () => {
    const stored = filesIn(
      { data: { games: { collection: [{ rulebooks: [{ url: `${STORE}/rules/catan.pdf`, hash: 'catan9' }] }] } } },
      ORIGIN,
    )!;
    const fake = new FakeCaches();
    online(fake, A);
    await saveRulebook(`${STORE}/rules/catan.pdf`, {
      build: A,
      caches: storage(fake),
      fetcher: () => Promise.resolve(new Response('%PDF-c')),
      files: () => Promise.resolve(stored),
      origin: ORIGIN,
    });
    const copy = (await (await fake.open(RULEBOOKS)).match(`${STORE}/rules/catan.pdf`))!;
    expect(copy.headers.get(RULEBOOK_VERSION)).toBe('catan9');
  });
});

describe('saveRulebook', () => {
  /** A network serving A's reader and `files`, counting each fetch of a rulebook. */
  function serving(fake: FakeCaches, files: Record<string, Response | (() => Response)>) {
    online(fake, A);
    const fetched: string[] = [];
    const fetcher = (path: string) => {
      fetched.push(path);
      const file = files[path];
      if (!file) return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(typeof file === 'function' ? file() : file.clone());
    };
    return { fetched, fetcher };
  }

  it("saves the whole file, marked with the answer's hash of it, then the reader", async () => {
    const fake = new FakeCaches();
    const { fetcher } = serving(fake, {
      '/rules/catan.pdf': new Response('%PDF-catan', { headers: { 'Content-Type': 'application/pdf' } }),
    });
    await saveRulebook('/rules/catan.pdf', { build: A, caches: storage(fake), fetcher, files, origin: ORIGIN });
    const copy = (await (await fake.open(RULEBOOKS)).match('/rules/catan.pdf'))!;
    expect(await copy.text()).toBe('%PDF-catan');
    expect(copy.status).toBe(200);
    expect(copy.headers.get(RULEBOOK_VERSION)).toBe('catan1');
    expect(copy.headers.get('Content-Type')).toBe('application/pdf');
    expect(await readerSaved(A, storage(fake))).toBe(true);
  });

  it('fetches a rulebook already saved no more, only completes its reader', async () => {
    const fake = new FakeCaches();
    const { fetched, fetcher } = serving(fake, {});
    await fake.saveRulebook('/rules/azul.pdf');
    await saveRulebook('/rules/azul.pdf', { build: A, caches: storage(fake), fetcher, files, origin: ORIGIN });
    expect(fetched).toEqual([]);
    expect(await readerSaved(A, storage(fake))).toBe(true);
  });

  it("fails, saving nothing, for an answer that isn't the whole file", async () => {
    const fake = new FakeCaches();
    const { fetcher } = serving(fake, {
      '/rules/catan.pdf': new Response('gone', { status: 404 }),
      '/rules/azul.pdf': new Response('%PDF', { status: 206 }),
    });
    await expect(
      saveRulebook('/rules/catan.pdf', { build: A, caches: storage(fake), fetcher, files, origin: ORIGIN }),
    ).rejects.toThrow('/rules/catan.pdf: 404');
    await expect(
      saveRulebook('/rules/azul.pdf', { build: A, caches: storage(fake), fetcher, files, origin: ORIGIN }),
    ).rejects.toThrow('/rules/azul.pdf: 206');
    expect(fake.paths(RULEBOOKS)).toEqual([]);
    expect(await readerSaved(A, storage(fake))).toBe(false);
  });

  it("fails when the reader can't be had", async () => {
    const fake = new FakeCaches();
    const { fetcher } = serving(fake, { '/rules/catan.pdf': new Response('%PDF') });
    offline(fake);
    await expect(
      saveRulebook('/rules/catan.pdf', { build: A, caches: storage(fake), fetcher, files, origin: ORIGIN }),
    ).rejects.toThrow();
  });

  it('marks a rulebook the answer has no hash for with an empty one', async () => {
    const fake = new FakeCaches();
    const { fetcher } = serving(fake, { '/rules/new.pdf': new Response('%PDF') });
    await saveRulebook('/rules/new.pdf', { build: A, caches: storage(fake), fetcher, files, origin: ORIGIN });
    expect((await (await fake.open(RULEBOOKS)).match('/rules/new.pdf'))!.headers.get(RULEBOOK_VERSION)).toBe('');
    // The answer names no hash for it, so the update leaves it.
    await activate(A, storage(fake), FILES);
    expect(fake.paths(RULEBOOKS)).toEqual(['/rules/new.pdf']);
  });
});

describe('saveRulebook', () => {
  it('marks a copy with the hash named before it was fetched, so a newer answer prunes it', async () => {
    const fake = new FakeCaches();
    online(fake, A);
    let hash = 'old';
    const named = () => Promise.resolve({ ...FILES, rulebooks: { [`${ORIGIN}/rules/azul.pdf`]: hash } });
    const fetcher = () => {
      hash = 'new';
      return Promise.resolve(new Response('%PDF-old'));
    };
    await saveRulebook('/rules/azul.pdf', { build: A, caches: storage(fake), fetcher, files: named, origin: ORIGIN });
    const copy = await (await fake.open(RULEBOOKS)).match('/rules/azul.pdf');
    expect(copy?.headers.get(RULEBOOK_VERSION)).toBe('old');
  });
});

describe('saver', () => {
  /** A saver over a network whose rulebook fetches wait until `release`d. */
  function setUp(answer: () => Response = () => new Response('%PDF')) {
    const fake = new FakeCaches();
    online(fake, A);
    const fetched: string[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetcher = async (path: string) => {
      fetched.push(path);
      await gate;
      return answer();
    };
    const replies: SaveReply[] = [];
    const reply = (r: SaveReply) => {
      replies.push(r);
    };
    return {
      fake,
      fetched,
      release,
      replies,
      reply,
      saving: saver({ build: A, caches: storage(fake), fetcher, files, origin: ORIGIN }),
    };
  }
  const ask = (path: string, save: boolean) => ({ type: SAVE_MESSAGE, path, save });
  const states = (replies: SaveReply[]) => replies.map((r) => `${r.path} ${r.state}`);

  it('fetches a rulebook once however often it is asked to save it, then saves again when asked after', async () => {
    const { fetched, release, saving, fake } = setUp();
    const first = saving.save('/rules/catan.pdf');
    const second = saving.save('/rules/catan.pdf');
    expect(second).toBe(first);
    release();
    expect(await first).toBe('saved');
    expect(fetched).toEqual(['/rules/catan.pdf']);
    await (await fake.open(RULEBOOKS)).delete('/rules/catan.pdf');
    expect(await saving.save('/rules/catan.pdf')).toBe('saved');
    expect(fetched).toEqual(['/rules/catan.pdf', '/rules/catan.pdf']);
  });

  it("saves the reader's files once for rulebooks saved at once, and again for a save after", async () => {
    const { fake, release, saving } = setUp();
    const shell = await fake.open(A.shell);
    const addAll = vi.spyOn(shell, 'addAll');
    const both = Promise.all([saving.save('/rules/catan.pdf'), saving.save('/rules/azul.pdf')]);
    release();
    expect(await both).toEqual(['saved', 'saved']);
    expect(addAll.mock.calls).toEqual([[A.reader]]);
    expect(fake.paths(RULEBOOKS)).toEqual(['/rules/azul.pdf', '/rules/catan.pdf']);
    // Lost since (cleared storage), a file is fetched again by the next save.
    await shell.delete(A.reader[0]);
    await (await fake.open(RULEBOOKS)).delete('/rules/azul.pdf');
    expect(await saving.save('/rules/azul.pdf')).toBe('saved');
    expect(addAll.mock.calls).toEqual([[A.reader], [[A.reader[0]]]]);
  });

  it("fails each save sharing a reader that can't be had", async () => {
    const { fake, release, saving } = setUp();
    vi.spyOn(await fake.open(A.shell), 'addAll').mockRejectedValue(new TypeError('Failed to fetch'));
    const both = Promise.all([saving.save('/rules/catan.pdf'), saving.save('/rules/azul.pdf')]);
    release();
    expect(await both).toEqual(['failed', 'failed']);
  });

  it('says the device is full when the browser has no room for the rulebook, or for the reader', async () => {
    const quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    const { fake, release, replies, reply, saving } = setUp();
    release();
    const rulebooks = await fake.open(RULEBOOKS);
    const put = vi.spyOn(rulebooks, 'put').mockRejectedValueOnce(quota());
    await saving.answer(ask('/rules/catan.pdf', true), reply);
    expect(states(replies)).toEqual(['/rules/catan.pdf saving', '/rules/catan.pdf full']);
    expect(fake.paths(RULEBOOKS)).toEqual([]);
    put.mockRestore();
    vi.spyOn(await fake.open(A.shell), 'addAll').mockRejectedValueOnce(quota());
    expect(await saving.save('/rules/azul.pdf')).toBe('full');
  });

  it('says a rulebook not saved is unsaved, and saves nothing unasked', async () => {
    const { fetched, replies, reply, saving } = setUp();
    await saving.answer(ask('/rules/catan.pdf', false), reply);
    expect(states(replies)).toEqual(['/rules/catan.pdf unsaved']);
    expect(fetched).toEqual([]);
  });

  it('says a saved rulebook is saved', async () => {
    const { fake, fetched, replies, reply, saving } = setUp();
    await fake.saveRulebook('/rules/azul.pdf');
    await saving.answer(ask('/rules/azul.pdf', true), reply);
    expect(states(replies)).toEqual(['/rules/azul.pdf saved']);
    expect(fetched).toEqual([]);
  });

  it('saves the rulebook when asked, the reader with it, saying it is saving and then saved', async () => {
    const { fake, release, replies, reply, saving } = setUp();
    const answered = saving.answer(ask('/rules/catan.pdf', true), reply);
    await vi.waitFor(() => expect(states(replies)).toEqual(['/rules/catan.pdf saving']));
    release();
    await answered;
    expect(states(replies)).toEqual(['/rules/catan.pdf saving', '/rules/catan.pdf saved']);
    expect(fake.paths(RULEBOOKS)).toEqual(['/rules/catan.pdf']);
    expect(await readerSaved(A, storage(fake))).toBe(true);
  });

  it('says a save that fails has failed, and keeps nothing of it', async () => {
    const { fake, release, replies, reply, saving } = setUp(() => new Response('', { status: 500 }));
    release();
    await saving.answer(ask('/rules/catan.pdf', true), reply);
    expect(states(replies)).toEqual(['/rules/catan.pdf saving', '/rules/catan.pdf failed']);
    expect(fake.paths(RULEBOOKS)).toEqual([]);
  });

  it('tells a page that only asks of a save under way, one begun on opening the rulebook, and how it ends', async () => {
    const { fetched, release, replies, reply, saving } = setUp();
    const opened = saving.save('/rules/azul.pdf');
    const answered = saving.answer(ask('/rules/azul.pdf', false), reply);
    const tapped = saving.answer(ask('/rules/azul.pdf', true), reply);
    release();
    await Promise.all([opened, answered, tapped]);
    expect(states(replies)).toEqual([
      '/rules/azul.pdf saving',
      '/rules/azul.pdf saving',
      '/rules/azul.pdf saved',
      '/rules/azul.pdf saved',
    ]);
    expect(fetched).toEqual(['/rules/azul.pdf']);
  });

  it('tells of each save that ends saved once, however many asked for it, and of none that failed', async () => {
    const fake = new FakeCaches();
    online(fake, A);
    const told: string[] = [];
    let ok = true;
    const saving = saver(
      {
        build: A,
        caches: storage(fake),
        fetcher: () => Promise.resolve(new Response('%PDF', { status: ok ? 200 : 500 })),
        files,
        origin: ORIGIN,
      },
      { saved: (path) => told.push(path) },
    );
    const replies: SaveReply[] = [];
    await Promise.all([
      saving.save('/rules/azul.pdf'),
      saving.answer(ask('/rules/azul.pdf', true), (r) => replies.push(r)),
    ]);
    expect(told).toEqual(['/rules/azul.pdf']);
    ok = false;
    expect(await saving.save('/rules/catan.pdf')).toBe('failed');
    expect(told).toEqual(['/rules/azul.pdf']);
  });

  it('answers nothing but its own message, for a rulebook the games answer names', async () => {
    const { fetched, release, replies, reply, saving } = setUp();
    release();
    for (const message of [
      null,
      'save',
      42,
      { type: 'other', path: '/rules/catan.pdf', save: true },
      { type: SAVE_MESSAGE, path: '/rules/elsewhere.pdf', save: true },
      { type: SAVE_MESSAGE, path: '/api/votes', save: true },
      { type: SAVE_MESSAGE, path: 'toString', save: true },
      { type: SAVE_MESSAGE, path: 7, save: true },
      { type: SAVE_MESSAGE, path: '/rules/catan.pdf', save: 'yes' },
      { type: SAVE_MESSAGE, path: '/rules/catan.pdf' },
    ])
      await saving.answer(message, reply);
    expect(replies).toEqual([]);
    expect(fetched).toEqual([]);
  });
});

describe('isReaderMessage', () => {
  it("knows only the message an older build's worker sends a newer one", () => {
    expect(isReaderMessage({ type: READER_MESSAGE })).toBe(true);
    for (const message of [
      null,
      undefined,
      READER_MESSAGE,
      42,
      {},
      { type: SAVE_MESSAGE, path: '/rules/azul.pdf', save: true },
    ]) {
      expect(isReaderMessage(message)).toBe(false);
    }
  });
});
