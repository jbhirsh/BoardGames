// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ASSETS,
  FAILURE_MESSAGE,
  GAMES,
  READER_MESSAGE,
  RULEBOOK_VERSION,
  RULEBOOKS,
  SAVE_MESSAGE,
  SHELL_PREFIX,
} from '../sw/shell';

// sw.ts in a worker scope with vite's constants, driven by browser events.
// swShell.test.ts covers caches. Fakes over Maps. Node, not jsdom: no DOM in
// workers, and jsdom's Blob breaks Node 24's Response ("[object Blob]").

// sw.ts uses WebWorker types, incompatible with DOM, so it's loaded by an
// untyped path.
const SW = '../sw/sw';

const ORIGIN = 'https://game-room.example';
const VERSION = 'b';
const SHELL = `${SHELL_PREFIX}${VERSION}`;
const OLD_SHELL = `${SHELL_PREFIX}a`;
const PRECACHE = ['/assets/index-b.js', '/words/enable.txt'];
const READER = ['/assets/worker-b.js', '/pdfjs/wasm/openjpeg.wasm'];
const RULEBOOK_HASHES = { '/rules/azul.pdf': 'azul1', '/rules/catan.pdf': 'catan1' };
const STORE = 'https://store1.public.blob.vercel-storage.com';
const ART_PATHS = ['/art/azul-aaaaaaaaaaaa.webp', '/art/ark-nova-cccccccccccc.webp'];

/**
 * The worker's saved answer (#384) gives file hashes and addresses: Azul in the
 * store, Catan local, wishlist art.
 */
const ANSWER = {
  data: {
    games: {
      collection: [
        {
          art: { url: STORE + ART_PATHS[0], hash: 'aaaaaaaaaaaa' },
          rulebooks: [{ url: `${STORE}/rules/azul.pdf`, hash: 'azul1' }],
        },
        { rulebooks: [{ url: '/rules/catan.pdf', hash: 'catan1' }] },
      ],
      wishlist: [{ art: { url: STORE + ART_PATHS[1], hash: 'cccccccccccc' } }],
    },
  },
};

const pathOf = (request: RequestInfo | URL) =>
  new URL(typeof request === 'object' && 'url' in request ? request.url : String(request), ORIGIN).pathname;

/** What the fake network answers, by path; a path it lacks fails, as offline. */
type Network = Map<string, () => Response>;

/** A Cache over a Map, fetching as Cache.addAll does: every file or none. */
/** A cache entry's key: the path, but for the two queries' answers, which only their address tells apart. */
const keyOf = (request: RequestInfo | URL) => {
  const address = request instanceof Request ? request.url : String(request);
  return address.includes('operationName=ApprovedCards') ? `${pathOf(request)} cards` : pathOf(request);
};

class FakeCache {
  entries = new Map<string, Response>();
  match(request: RequestInfo | URL) {
    return Promise.resolve(this.entries.get(keyOf(request))?.clone());
  }
  put(request: RequestInfo | URL, response: Response) {
    this.entries.set(keyOf(request), response);

    return Promise.resolve();
  }
  delete(request: RequestInfo | URL) {
    return Promise.resolve(this.entries.delete(keyOf(request)));
  }
  keys() {
    return Promise.resolve([...this.entries.keys()].map((path) => new Request(ORIGIN + path)));
  }
  async addAll(paths: string[]) {
    const responses = await Promise.all(paths.map((path) => fetch(path)));
    paths.forEach((path, i) => this.entries.set(path, responses[i]));
  }
}

class FakeCaches {
  caches = new Map<string, FakeCache>();
  open(name: string) {
    if (!this.caches.has(name)) this.caches.set(name, new FakeCache());
    return Promise.resolve(this.caches.get(name)!);
  }
  keys() {
    return Promise.resolve([...this.caches.keys()]);
  }
  delete(name: string) {
    return Promise.resolve(this.caches.delete(name));
  }
  async match(request: RequestInfo | URL, options?: { cacheName?: string }) {
    for (const [name, cache] of this.caches) {
      if (options?.cacheName !== undefined && name !== options.cacheName) continue;
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    return undefined;
  }
  /** The paths in cache `name`, sorted, or null if there is none. */
  paths(name: string) {
    const cache = this.caches.get(name);
    return cache ? [...cache.entries.keys()].sort() : null;
  }
}

/** The parts of an ExtendableEvent sw.ts uses, keeping what it waits on. */
class FakeEvent {
  waits: Array<Promise<unknown>> = [];
  waitUntil(promise: Promise<unknown>) {
    this.waits.push(promise);
  }
  /** Everything it was kept alive for, settled. */
  async done() {
    for (let seen = 0; seen < this.waits.length; seen = this.waits.length) await Promise.allSettled(this.waits);
  }
}

class FakeFetchEvent extends FakeEvent {
  request: Request;
  answer: Promise<Response> | null = null;
  constructor(request: Request) {
    super();
    this.request = request;
  }
  respondWith(answer: Promise<Response>) {
    this.answer = answer;
  }
}

class FakeMessageEvent extends FakeEvent {
  data: unknown;
  ports: Array<{ postMessage: (reply: unknown) => void }>;
  constructor(data: unknown, ports: FakeMessageEvent['ports'] = []) {
    super();
    this.data = data;
    this.ports = ports;
  }
}

/** A newer build's worker, installing or waiting. */
interface Worker {
  postMessage: (message: unknown) => void;
}

/** A worker's global scope, as much of it as sw.ts reaches. */
interface Scope {
  listeners: Map<string, (event: FakeEvent) => void>;
  addEventListener: (type: string, listener: (event: FakeEvent) => void) => void;
  location: { origin: string };
  registration: { installing: Worker | null; waiting: Worker | null };
  clients: {
    claim: () => Promise<void>;
    matchAll: (options?: unknown) => Promise<Array<{ postMessage: (message: unknown) => void }>>;
  };
  navigator: { connection?: { saveData: boolean } };
}

let network: Network;
let caches: FakeCaches;
let scope: Scope;
let fetched: string[];
/** What the worker told the open pages (#360). */
let tellPages: ReturnType<typeof vi.fn<(message: unknown) => void>>;

/** Serves `paths` (each answering its own path) beside what the network has. */
function serve(...paths: string[]) {
  for (const path of paths) network.set(path, () => new Response(path));
}

/** Loads sw.ts afresh into a new scope, so each test starts with its module's state empty. */
async function load() {
  vi.resetModules();
  await import(/* @vite-ignore */ SW);
}

beforeEach(() => {
  network = new Map();
  caches = new FakeCaches();
  fetched = [];
  tellPages = vi.fn<(message: unknown) => void>();
  const listeners: Scope['listeners'] = new Map();
  scope = {
    listeners,
    addEventListener: (type, listener) => listeners.set(type, listener),
    location: { origin: ORIGIN },
    registration: { installing: null, waiting: null },
    clients: { claim: vi.fn(async () => {}), matchAll: vi.fn(() => Promise.resolve([{ postMessage: tellPages }])) },
    navigator: {},
  };
  vi.stubGlobal('self', scope);
  vi.stubGlobal('caches', caches);
  vi.stubGlobal(
    'fetch',
    vi.fn((request: RequestInfo | URL) => {
      const path = pathOf(request);
      fetched.push(path);
      const answer = network.get(path);
      if (!answer) return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(answer());
    }),
  );
  vi.stubGlobal('__PRECACHE__', PRECACHE);
  vi.stubGlobal('__READER__', READER);
  vi.stubGlobal('__SW_VERSION__', VERSION);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Sends `event` to sw.ts's listener for `type`. */
function dispatch<E extends FakeEvent>(type: string, event: E): E {
  scope.listeners.get(type)!(event);
  return event;
}

/** A request the page makes, for a path on this site or a full address; `navigate` for a page's. */
function request(path: string, init: RequestInit & { navigate?: boolean } = {}): Request {
  const req = new Request(path.startsWith('https://') ? path : ORIGIN + path, init);
  // The Fetch API won't make a navigation; the browser does.
  return init.navigate ? Object.defineProperty(req, 'mode', { value: 'navigate' }) : req;
}

/** Fetches `path` through sw.ts: its answer, or null when it leaves the request to the browser. */
async function get(path: string, init?: RequestInit & { navigate?: boolean }) {
  const event = dispatch('fetch', new FakeFetchEvent(request(path, init)));
  return { event, response: event.answer && (await event.answer) };
}

/** The games answer saved, as a good one is. */
const saveAnswer = async (answer: unknown = ANSWER) =>
  (await caches.open(GAMES)).put('/api/graphql', new Response(JSON.stringify(answer)));

/** A rulebook saved as sw.ts saves one: whole, marked with the answer's hash of it. */
async function saveRulebook(path: keyof typeof RULEBOOK_HASHES, body = '%PDF-0123456789') {
  await (
    await caches.open(RULEBOOKS)
  ).put(
    path,
    new Response(body, { headers: { 'Content-Type': 'application/pdf', [RULEBOOK_VERSION]: RULEBOOK_HASHES[path] } }),
  );
}

describe('install', () => {
  it("saves the build's app under its version", async () => {
    await load();
    serve('/', ...PRECACHE);
    await dispatch('install', new FakeEvent()).done();
    expect(caches.paths(SHELL)).toEqual(['/', ...PRECACHE].sort());
  });

  it('fails, saving nothing, without a network', async () => {
    await load();
    const event = dispatch('install', new FakeEvent());
    await expect(event.waits[0]).rejects.toThrow('Failed to fetch');
    expect(caches.paths(SHELL)).toEqual([]);
  });
});

describe('telling the pages what failed (#360)', () => {
  it('tells them an install that failed, then fails as before', async () => {
    await load();
    const event = dispatch('install', new FakeEvent());
    await expect(event.waits[0]).rejects.toThrow('Failed to fetch');
    expect(tellPages).toHaveBeenCalledExactlyOnceWith({ type: FAILURE_MESSAGE, kind: 'install', path: undefined });
    expect(scope.clients.matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true });
  });

  it('tells them nothing when the install works', async () => {
    await load();
    serve('/', ...PRECACHE);
    await dispatch('install', new FakeEvent()).done();
    expect(tellPages).not.toHaveBeenCalled();
  });
});

describe('activate', () => {
  it('drops older shells, then takes over the open tabs', async () => {
    await load();
    await caches.open(OLD_SHELL);
    await caches.open(SHELL);
    await dispatch('activate', new FakeEvent()).done();
    expect(await caches.keys()).not.toContain(OLD_SHELL);
    expect(scope.clients.claim).toHaveBeenCalledOnce();
  });

  it('completes the reader for a saved rulebook after taking over, then drops the shell kept for it', async () => {
    await load();
    await caches.open(SHELL);
    await (await caches.open(OLD_SHELL)).put('/assets/worker-a.js', new Response('a'));
    await saveRulebook('/rules/azul.pdf');
    serve(...READER);
    await dispatch('activate', new FakeEvent()).done();
    await vi.waitFor(async () => expect(await caches.keys()).not.toContain(OLD_SHELL));
    expect(caches.paths(SHELL)).toEqual([...READER].sort());
  });

  it('keeps the older shells when the reader is still incomplete, offline', async () => {
    await load();
    await caches.open(SHELL);
    await caches.open(OLD_SHELL);
    await saveRulebook('/rules/azul.pdf');
    await dispatch('activate', new FakeEvent()).done();
    await vi.waitFor(() => expect(fetched).toEqual(READER));
    expect(await caches.keys()).toContain(OLD_SHELL);
  });
});

describe('fetch', () => {
  it.each([
    ['/api/graphql', {}],
    ['/assets/index-b.js', { method: 'POST', body: 'x' }],
    ['/favicon.ico', {}],
  ])('leaves %s to the browser', async (path, init) => {
    await load();
    expect((await get(path, init)).response).toBeNull();
  });

  it('leaves other sites to the browser', async () => {
    await load();
    const event = dispatch('fetch', new FakeFetchEvent(new Request('https://cf.geekdo-images.com/pic.jpg')));
    expect(event.answer).toBeNull();
  });

  it("answers for the store only for its rulebooks and box art, and leaves anything else of it, or a lookalike host's, to the browser", async () => {
    await load();
    for (const url of [
      `${STORE}/notes.txt`,
      `${STORE}/art/azul.png`,
      `${STORE}/rules/azul.docx`,
      'https://store1.public.blob.vercel-storage.com.evil.example/art/azul-aaaaaaaaaaaa.webp',
      'http://store1.public.blob.vercel-storage.com/art/azul-aaaaaaaaaaaa.webp',
    ]) {
      expect(dispatch('fetch', new FakeFetchEvent(new Request(url))).answer, url).toBeNull();
    }
    serve(ART_PATHS[0], '/rules/azul.pdf');
    for (const url of [STORE + ART_PATHS[0], `${STORE}/rules/azul.pdf`]) {
      const event = dispatch('fetch', new FakeFetchEvent(new Request(url)));
      expect((await event.answer)!.ok, url).toBe(true);
      await event.done();
    }
  });

  describe('a page', () => {
    beforeEach(async () => {
      await load();
      await (await caches.open(SHELL)).put('/', new Response('saved app'));
      await (await caches.open(OLD_SHELL)).put('/', new Response('old app'));
    });

    it("is the network's, and the saved app is left as it was", async () => {
      network.set('/rules/catan', () => new Response('new app'));
      expect(await (await get('/rules/catan', { navigate: true })).response!.text()).toBe('new app');
      expect(await (await caches.match('/', { cacheName: SHELL }))!.text()).toBe('saved app');
    });

    it("is this build's saved app offline", async () => {
      expect(await (await get('/rules/catan', { navigate: true })).response!.text()).toBe('saved app');
    });

    it('is the saved app when the network is slow', async () => {
      vi.useFakeTimers();
      network.set('/', () => new Response('late'));
      vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(() => {}));
      const event = dispatch('fetch', new FakeFetchEvent(request('/', { navigate: true })));
      await vi.advanceTimersByTimeAsync(3999);
      let answered = false;
      void event.answer!.then(() => (answered = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(answered).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await (await event.answer!).text()).toBe('saved app');
    });

    it('is a network error offline before the app is saved', async () => {
      await caches.delete(SHELL);
      expect((await get('/', { navigate: true })).response!.type).toBe('error');
    });
  });

  describe('the games query', () => {
    const GAMES_URL = '/api/graphql?operationName=Games&query=query%20Games';
    // An answer that holds the games, as the worker saves only those.
    const answer = (name: string) => JSON.stringify({ data: { games: { name } } });
    const savedAnswer = async () => (await caches.match('/api/graphql', { cacheName: GAMES }))?.text();

    beforeEach(load);

    it("is the network's, saved for next time", async () => {
      network.set('/api/graphql', () => new Response(answer('fresh')));
      const { event, response } = await get(GAMES_URL);
      expect(await response!.text()).toBe(answer('fresh'));
      await event.done();
      expect(await savedAnswer()).toBe(answer('fresh'));
    });

    it("keeps the cards query's answer apart, and serves it with no network", async () => {
      const cards = JSON.stringify({ data: { approvedCards: [] } });
      const url = '/api/graphql?operationName=ApprovedCards&query=query%20ApprovedCards';
      network.set('/api/graphql', () => new Response(cards));
      const online = await get(url);
      expect(await online.response!.text()).toBe(cards);
      await online.event.done();
      expect(await savedAnswer()).toBeUndefined();
      network.delete('/api/graphql');
      const offline = await get(url);
      expect(await offline.response!.text()).toBe(cards);
      expect(offline.response!.headers.get('X-From-Cache')).toBe('1');
    });

    describe('and the files it names (#384)', () => {
      const FILES_ANSWER = JSON.stringify(ANSWER);

      it('saves every box art a good answer names, once the answer is saved', async () => {
        for (const path of ART_PATHS) serve(path);
        network.set('/api/graphql', () => new Response(FILES_ANSWER));
        const { event } = await get(GAMES_URL);
        await event.done();
        expect(caches.paths(ASSETS)).toEqual([...ART_PATHS].sort());
        expect(fetch).toHaveBeenCalledWith(STORE + ART_PATHS[0], { mode: 'cors' });
      });

      it('still saves the answer when a picture cannot be had, and saves the others', async () => {
        serve(ART_PATHS[1]);
        network.set('/api/graphql', () => new Response(FILES_ANSWER));
        const { event } = await get(GAMES_URL);
        await event.done();
        expect(await savedAnswer()).toBe(FILES_ANSWER);
        expect(caches.paths(ASSETS)).toEqual([ART_PATHS[1]]);
      });

      it('saves no art from an answer that names none, as one from before the files moved', async () => {
        network.set('/api/graphql', () => new Response(answer('old')));
        const { event } = await get(GAMES_URL);
        await event.done();
        expect(caches.paths(ASSETS)).toBeNull();
      });

      it('clears the art and rulebooks the new answer no longer names, and keeps the rest', async () => {
        const assets = await caches.open(ASSETS);
        await assets.put('/art/gone-bbbbbbbbbbbb.webp', new Response('old art'));
        await assets.put('/assets/later.js', new Response('code'));
        await saveRulebook('/rules/azul.pdf');
        await (
          await caches.open(RULEBOOKS)
        ).put('/rules/azul.pdf', new Response('%PDF', { headers: { [RULEBOOK_VERSION]: 'azul0' } }));
        for (const path of ART_PATHS) serve(path);
        network.set('/api/graphql', () => new Response(FILES_ANSWER));
        const { event } = await get(GAMES_URL);
        await event.done();
        expect(caches.paths(ASSETS)).toEqual([...ART_PATHS, '/assets/later.js'].sort());
      });
    });

    it('is the saved answer offline, or when the network answers an error, which is not saved', async () => {
      await (await caches.open(GAMES)).put('/api/graphql', new Response('saved'));
      expect(await (await get(GAMES_URL)).response!.text()).toBe('saved');
      network.set('/api/graphql', () => new Response('down', { status: 503 }));
      const { event, response } = await get(GAMES_URL);
      expect(await response!.text()).toBe('saved');
      await event.done();
      expect(await savedAnswer()).toBe('saved');
    });

    it("marks the saved answer it serves, so the page can say so, and not the network's", async () => {
      await (await caches.open(GAMES)).put('/api/graphql', new Response('saved'));
      const offline = (await get(GAMES_URL)).response!;
      expect(offline.headers.get('X-From-Cache')).toBe('1');
      expect(await offline.text()).toBe('saved');
      network.set('/api/graphql', () => new Response(JSON.stringify(ANSWER)));
      expect((await get(GAMES_URL)).response!.headers.get('X-From-Cache')).toBeNull();
    });

    it("keeps the saved answer when the network answers 200 with GraphQL's error, or no JSON", async () => {
      await (await caches.open(GAMES)).put('/api/graphql', new Response('saved'));
      for (const body of [
        JSON.stringify({ data: null, errors: [{ message: 'database unreachable' }] }),
        JSON.stringify({ data: {} }),
        '<html>an error page</html>',
      ]) {
        network.set('/api/graphql', () => new Response(body));
        const { event, response } = await get(GAMES_URL);
        expect(await response!.text()).toBe('saved');
        await event.done();
        expect(await savedAnswer()).toBe('saved');
      }
    });

    it("gives the page GraphQL's error when nothing is saved, so it can say so", async () => {
      const error = JSON.stringify({ data: null, errors: [{ message: 'database unreachable' }] });
      network.set('/api/graphql', () => new Response(error));
      const { event, response } = await get(GAMES_URL);
      expect(await response!.text()).toBe(error);
      await event.done();
      expect(await savedAnswer()).toBeUndefined();
    });

    it('fails as the network did, offline with nothing saved', async () => {
      const event = dispatch('fetch', new FakeFetchEvent(request(GAMES_URL)));
      await expect(event.answer).rejects.toThrow('Failed to fetch');
    });

    it('is the saved answer when the network is slow, and the late answer is saved', async () => {
      vi.useFakeTimers();
      await (await caches.open(GAMES)).put('/api/graphql', new Response('saved'));
      let land: (r: Response) => void = () => {};
      vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>((resolve) => (land = resolve)));
      const event = dispatch('fetch', new FakeFetchEvent(request(GAMES_URL)));
      await vi.advanceTimersByTimeAsync(4000);
      expect(await (await event.answer!).text()).toBe('saved');
      land(new Response(answer('late')));
      await event.done();
      expect(await savedAnswer()).toBe(answer('late'));
    });

    it("waits for a slow network when the page asks for the network's answer, though a copy is saved", async () => {
      vi.useFakeTimers();
      await (await caches.open(GAMES)).put('/api/graphql', new Response('saved'));
      let land: (r: Response) => void = () => {};
      vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>((resolve) => (land = resolve)));
      const event = dispatch('fetch', new FakeFetchEvent(request(GAMES_URL, { cache: 'reload' })));
      await vi.advanceTimersByTimeAsync(10_000);
      land(new Response(answer('edited')));
      expect(await (await event.answer!).text()).toBe(answer('edited'));
      await event.done();
      expect(await savedAnswer()).toBe(answer('edited'));
    });

    it('waits for a slow network when nothing is saved yet', async () => {
      vi.useFakeTimers();
      let land: (r: Response) => void = () => {};
      vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>((resolve) => (land = resolve)));
      const event = dispatch('fetch', new FakeFetchEvent(request(GAMES_URL)));
      await vi.advanceTimersByTimeAsync(10_000);
      land(new Response('late'));
      expect(await (await event.answer!).text()).toBe('late');
    });
  });

  describe("a file of the build's app", () => {
    it('comes from its shell, not the network', async () => {
      await load();
      await (await caches.open(SHELL)).put('/assets/index-b.js', new Response('saved code'));
      serve('/assets/index-b.js');
      expect(await (await get('/assets/index-b.js')).response!.text()).toBe('saved code');
      expect(fetched).toEqual([]);
    });

    it("is the network's when its shell lacks it, and saved there", async () => {
      await load();
      serve('/assets/worker-b.js');
      const { event, response } = await get('/assets/worker-b.js');
      expect(await response!.text()).toBe('/assets/worker-b.js');
      await event.done();
      expect(caches.paths(SHELL)).toEqual(['/assets/worker-b.js']);
    });

    it("offline, is any cache's copy: a newer build's or an older shell's", async () => {
      await load();
      await (await caches.open(OLD_SHELL)).put('/assets/worker-b.js', new Response('kept'));
      expect(await (await get('/assets/worker-b.js')).response!.text()).toBe('kept');
    });

    it('offline with no copy anywhere, fails as the network did', async () => {
      await load();
      await expect(get('/assets/worker-b.js')).rejects.toThrow('Failed to fetch');
    });
  });

  describe('another file of the app', () => {
    it('is saved as fetched, and answered from the copy after', async () => {
      await load();
      serve('/assets/RulesPage-b.js');
      const first = await get('/assets/RulesPage-b.js');
      await first.event.done();
      network.clear();
      expect(await (await get('/assets/RulesPage-b.js')).response!.text()).toBe('/assets/RulesPage-b.js');
      expect(caches.paths(ASSETS)).toEqual(['/assets/RulesPage-b.js']);
    });

    it('is box art in the store, saved as fetched like any other, and answered from the copy after', async () => {
      await load();
      serve(ART_PATHS[0]);
      const { event, response } = await get(STORE + ART_PATHS[0]);
      expect(response!.ok).toBe(true);
      await event.done();
      network.clear();
      expect(await (await get(STORE + ART_PATHS[0])).response!.text()).toBe(ART_PATHS[0]);
      expect(caches.paths(ASSETS)).toEqual([ART_PATHS[0]]);
    });

    it("isn't saved when the network's answer is an error", async () => {
      await load();
      network.set('/art/missing.webp', () => new Response('gone', { status: 404 }));
      const { event, response } = await get('/art/missing.webp');
      expect(response!.status).toBe(404);
      await event.done();
      expect(caches.paths(ASSETS)).toEqual([]);
    });

    it("is answered all the same when it can't be saved", async () => {
      await load();
      serve('/art/catan.webp');
      vi.spyOn(await caches.open(ASSETS), 'put').mockRejectedValue(
        new DOMException('The quota has been exceeded.', 'QuotaExceededError'),
      );
      const { event, response } = await get('/art/catan.webp');
      expect(response!.ok).toBe(true);
      await event.done();
      await Promise.all(event.waits.map((wait) => expect(wait).resolves.toBeUndefined()));
    });
  });
});

describe('a rulebook', () => {
  const PDF = '%PDF-0123456789';

  describe('saved', () => {
    beforeEach(async () => {
      await load();
      await saveRulebook('/rules/azul.pdf', PDF);
      // With its reader, which an opened rulebook completes otherwise (below).
      const shell = await caches.open(SHELL);
      for (const path of READER) await shell.put(path, new Response(path));
    });

    it('is answered whole from the copy, with its own length', async () => {
      const { response } = await get('/rules/azul.pdf');
      expect(response!.status).toBe(200);
      expect(Object.fromEntries(response!.headers)).toEqual({
        'accept-ranges': 'bytes',
        'content-length': String(PDF.length),
        'content-type': 'application/pdf',
      });
      expect(await response!.text()).toBe(PDF);
      expect(fetched).toEqual([]);
    });

    it('is cut into the byte range the reader asks for', async () => {
      const { response } = await get('/rules/azul.pdf', { headers: { Range: 'bytes=5-9' } });
      expect(response!.status).toBe(206);
      expect(response!.headers.get('Content-Range')).toBe(`bytes 5-9/${PDF.length}`);
      expect(await response!.text()).toBe('01234');
    });

    it('answers a HEAD with the headers alone', async () => {
      const whole = (await get('/rules/azul.pdf', { method: 'HEAD' })).response!;
      expect([whole.status, whole.headers.get('Content-Length'), await whole.text()]).toEqual([
        200,
        String(PDF.length),
        '',
      ]);
      const part = (await get('/rules/azul.pdf', { method: 'HEAD', headers: { Range: 'bytes=0-4' } })).response!;
      expect([part.status, part.headers.get('Content-Length'), await part.text()]).toEqual([206, '5', '']);
    });

    it('refuses a range past its end', async () => {
      const { response } = await get('/rules/azul.pdf', { headers: { Range: 'bytes=99-' } });
      expect(response!.status).toBe(416);
      expect(response!.headers.get('Content-Range')).toBe(`bytes */${PDF.length}`);
    });

    it('is read from the cache once for all the range requests of it, and again for another rulebook', async () => {
      const match = vi.spyOn(await caches.open(RULEBOOKS), 'match');
      await get('/rules/azul.pdf', { headers: { Range: 'bytes=0-4' } });
      await get('/rules/azul.pdf', { headers: { Range: 'bytes=5-9' } });
      expect(match).toHaveBeenCalledOnce();
      await saveRulebook('/rules/catan.pdf', '%PDF-catan');
      expect(await (await get('/rules/catan.pdf')).response!.text()).toBe('%PDF-catan');
      expect(match).toHaveBeenCalledTimes(2);
    });

    it('takes a copy saved without a type for a PDF', async () => {
      await (await caches.open(RULEBOOKS)).put('/rules/catan.pdf', new Response(new TextEncoder().encode(PDF)));
      expect((await get('/rules/catan.pdf')).response!.headers.get('Content-Type')).toBe('application/pdf');
    });

    it('opened, completes a reader an update left incomplete', async () => {
      await caches.delete(SHELL);
      serve(...READER);
      const { event } = await get('/rules/azul.pdf');
      await event.done();
      expect(caches.paths(SHELL)).toEqual([...READER].sort());
    });
  });

  describe('not saved', () => {
    /** The network's rulebook, of `size` bytes as its headers say. */
    function online(path: string, size: number) {
      network.set(path, () => new Response(PDF, { headers: { 'Content-Length': String(size) } }));
      serve(...READER);
    }

    it("is the network's, and a small one is saved whole on its first open, marked with the answer's hash", async () => {
      await load();
      await saveAnswer();
      online('/rules/catan.pdf', PDF.length);
      const { event, response } = await get('/rules/catan.pdf');
      expect(await response!.text()).toBe(PDF);
      await event.done();
      expect(caches.paths(RULEBOOKS)).toEqual(['/rules/catan.pdf']);
      expect((await caches.match('/rules/catan.pdf', { cacheName: RULEBOOKS }))!.headers.get(RULEBOOK_VERSION)).toBe(
        'catan1',
      );
      expect(caches.paths(SHELL)).toEqual([...READER].sort());
    });

    it('asks the network for a warm request as the plain address, with the reader’s range and no header of its own, at the store too', async () => {
      await load();
      online('/rules/azul.pdf', 100);
      const { response } = await get(`${STORE}/rules/azul.pdf?warm=1`, { headers: { Range: 'bytes=0-9' } });
      expect(response!.ok).toBe(true);
      const sent = vi
        .mocked(fetch)
        .mock.calls.find(([r]) => String((r as Request).url).includes('azul.pdf'))![0] as Request;
      expect(sent.url).toBe(`${STORE}/rules/azul.pdf`);
      expect(sent.headers.get('Range')).toBe('bytes=0-9');
      expect([...sent.headers.keys()].sort()).toEqual(['range']);
    });

    it('is answered from the saved copy, ranges and all, for a warm request too', async () => {
      await load();
      await saveRulebook('/rules/azul.pdf', PDF);
      const { response } = await get('/rules/azul.pdf?warm=1', { headers: { Range: 'bytes=5-9' } });
      expect([response!.status, await response!.text()]).toEqual([206, '01234']);
      expect(fetched.filter((path) => path.endsWith('.pdf'))).toEqual([]);
    });

    it('is the store’s, a small one saved on its first open at the store’s address', async () => {
      await load();
      await saveAnswer();
      online('/rules/azul.pdf', PDF.length);
      const { event, response } = await get(`${STORE}/rules/azul.pdf`);
      expect(await response!.text()).toBe(PDF);
      await event.done();
      expect(caches.paths(RULEBOOKS)).toEqual(['/rules/azul.pdf']);
    });

    it.each([
      ['a large one', 3_000_000, '', {}],
      ['one opened ahead of a tap', 100, '?warm=1', {}],
      ['one opened while the browser saves data', 100, '', { connection: { saveData: true } }],
    ])('is not saved when it is %s', async (_, size, mark, navigator) => {
      scope.navigator = navigator;
      await load();
      online('/rules/catan.pdf', size);
      const { event, response } = await get(`/rules/catan.pdf${mark}`);
      expect(response!.ok).toBe(true);
      await event.done();
      expect(event.waits).toEqual([]);
      expect(caches.paths(RULEBOOKS)).toEqual([]);
    });
  });
});

describe('messages', () => {
  /** A MessagePort's sending end, keeping what is posted on it. */
  function port() {
    const replies: unknown[] = [];
    return { replies, postMessage: (reply: unknown) => replies.push(reply) };
  }

  it('answers the rules page on its port, saving the rulebook when asked', async () => {
    await load();
    await saveAnswer();
    serve('/rules/catan.pdf', ...READER);
    const page = port();
    await dispatch(
      'message',
      new FakeMessageEvent({ type: SAVE_MESSAGE, path: '/rules/catan.pdf', save: true }, [page]),
    ).done();
    expect(page.replies).toEqual([
      { path: '/rules/catan.pdf', state: 'saving' },
      { path: '/rules/catan.pdf', state: 'saved' },
    ]);
    expect(caches.paths(RULEBOOKS)).toEqual(['/rules/catan.pdf']);
  });

  it("answers nothing about a rulebook the saved games answer doesn't name, or with none saved", async () => {
    await load();
    serve('/rules/catan.pdf', ...READER);
    const page = port();
    await dispatch(
      'message',
      new FakeMessageEvent({ type: SAVE_MESSAGE, path: '/rules/catan.pdf', save: true }, [page]),
    ).done();
    await saveAnswer();
    await dispatch(
      'message',
      new FakeMessageEvent({ type: SAVE_MESSAGE, path: '/rules/elsewhere.pdf', save: true }, [page]),
    ).done();
    expect(page.replies).toEqual([]);
    expect(fetched).toEqual([]);
  });

  it('answers nothing sent without a port', async () => {
    await load();
    const event = dispatch(
      'message',
      new FakeMessageEvent({ type: SAVE_MESSAGE, path: '/rules/catan.pdf', save: true }),
    );
    expect(event.waits).toEqual([]);
  });

  it("completes this build's reader, waiting, when an older build's worker says it saved a rulebook", async () => {
    await load();
    await caches.open(OLD_SHELL);
    await saveRulebook('/rules/azul.pdf');
    serve(...READER);
    // A newer build still on its way in: the older shells may be its.
    scope.registration.waiting = { postMessage: () => {} };
    await dispatch('message', new FakeMessageEvent({ type: READER_MESSAGE })).done();
    expect(caches.paths(SHELL)).toEqual([...READER].sort());
    expect(await caches.keys()).toContain(OLD_SHELL);
  });

  it('completes the reader once however often asked at once', async () => {
    await load();
    await saveRulebook('/rules/azul.pdf');
    serve(...READER);
    const first = dispatch('message', new FakeMessageEvent({ type: READER_MESSAGE }));
    const second = dispatch('message', new FakeMessageEvent({ type: READER_MESSAGE }));
    expect(second.waits[0]).toBe(first.waits[0]);
    await first.done();
    expect(fetched).toEqual(READER);
  });

  it('tells a newer build, installing or waiting, of each rulebook it saves', async () => {
    await load();
    const installing = { postMessage: vi.fn() };
    // A browser that can't message one worker from another.
    const waiting = {
      postMessage: vi.fn(() => {
        throw new DOMException('Not supported', 'NotSupportedError');
      }),
    };
    scope.registration = { installing, waiting };
    await saveAnswer();
    serve('/rules/catan.pdf', ...READER);
    const page = port();
    await dispatch(
      'message',
      new FakeMessageEvent({ type: SAVE_MESSAGE, path: '/rules/catan.pdf', save: true }, [page]),
    ).done();
    expect(page.replies.at(-1)).toEqual({ path: '/rules/catan.pdf', state: 'saved' });
    expect(installing.postMessage).toHaveBeenCalledExactlyOnceWith({ type: READER_MESSAGE });
    expect(waiting.postMessage).toHaveBeenCalledExactlyOnceWith({ type: READER_MESSAGE });
  });
});
