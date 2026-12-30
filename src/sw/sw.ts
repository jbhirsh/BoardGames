/// <reference lib="webworker" />
// The service worker, for offline game nights; built to /sw.js by serviceWorker() (vite.config.ts).
// Logic: utils/offline.ts, ./shell.ts, utils/precache.ts. Pages, the games query and the cards'
// are network-first, else saved. The games answer holds file hashes (#384). Other API calls and sites
// (except Blob) are untouched.
import {
  CARDS_KEY,
  GAMES_KEY,
  parseRange,
  rangeHeaders,
  routeFor,
  savesOnOpen,
  savingData,
  WARM_PARAM,
  withoutWarm,
} from '../utils/offline';
import {
  activate,
  ASSETS,
  GAMES,
  healReader,
  install,
  FAILURE_MESSAGE,
  isReaderMessage,
  MATCH,
  pruneShells,
  READER_MESSAGE,
  saveArt,
  savedFiles,
  savedRulebook,
  saver,
  SHELL_PREFIX,
  type Build,
  type FailureKind,
  type Files,
  type SaveReply,
} from './shell';

declare const self: ServiceWorkerGlobalScope;
/** Paths saved at install: the app's code (every page's), the font, the word lists. */
declare const __PRECACHE__: string[];
/**
 * The reader's files (pdf.js worker, decoders), saved with the first rulebook and at install once
 * one is saved.
 */
declare const __READER__: string[];
/** A hash of index.html and every file saved in the shell (the precache and the reader's), naming it. */
declare const __SW_VERSION__: string;

// Sentry stamps sw.js on every build, so every deploy installs a new worker. The shell's name
// changes only with its files.
const SHELL = `${SHELL_PREFIX}${__SW_VERSION__}`;
const BUILD: Build = {
  shell: SHELL,
  precache: __PRECACHE__,
  reader: __READER__,
};
// The reader's files too: saved or not yet, they are this build's, kept in its shell.
const SHELL_PATHS = new Set([...__PRECACHE__, ...__READER__]);

// Files from the last good games answer, kept until a newer one (saveAnswer).
let named: Promise<Files | null> | null = null;
const files = () => (named ??= savedFiles(caches, self.location.origin));

/** Reports a failure (kind and path only) to open pages for Sentry (#360). Never fails. */
function fail(kind: FailureKind, path?: string): Promise<void> {
  return self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((pages) => {
      for (const page of pages) page.postMessage({ type: FAILURE_MESSAGE, kind, path });
    })
    .catch(() => {});
}

// Each rulebook saved once despite many requests; a waiting newer build is told (tellNewer).
const saving = saver(
  {
    build: BUILD,
    caches,
    // Asked of the server, as the browser's own copy may be of the file this one replaced.
    fetcher: (path) => fetch(path, { cache: 'no-cache' }),
    files,
    origin: self.location.origin,
  },
  { saved: () => tellNewer(), failed: (path) => void fail('rulebook-save', path) },
);
// Give a slow network this long before a page comes from the saved app.
const PAGE_TIMEOUT_MS = 4000;

// No skipWaiting: long-open tabs keep their loaded code, offline too.
self.addEventListener('install', (event) => {
  event.waitUntil(
    install(BUILD, caches).catch(async (error: unknown) => {
      await fail('install');
      throw error;
    }),
  );
});

self.addEventListener('activate', (event) => {
  const activated = files()
    .then((named) => activate(BUILD, caches, named))
    .then(() => self.clients.claim());
  event.waitUntil(activated);
  // After, not during: requests wait while a worker activates. If the
  // worker stops first, the next saved rulebook opened finishes it.
  void activated.then(() => heal());
});

// The rules page asking or saving (answered on its port, kept alive). Or an older worker reporting
// a save: complete this build's reader while online (tellNewer).
self.addEventListener('message', (event) => {
  const { data, ports } = event as { data: unknown; ports: readonly MessagePort[] };
  if (isReaderMessage(data)) return event.waitUntil(heal());
  const [port] = ports;
  if (port) event.waitUntil(saving.answer(data, (reply: SaveReply) => port.postMessage(reply)));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  switch (routeFor(request, self.location.origin, SHELL_PATHS)) {
    case 'page':
      return event.respondWith(page(request));
    case 'games':
      return event.respondWith(kept(event, GAMES_KEY, 'games', saveAnswer));
    case 'cards':
      return event.respondWith(kept(event, CARDS_KEY, 'approvedCards', saveCards));
    case 'rulebook':
      return event.respondWith(rulebook(event));
    case 'shell':
      return event.respondWith(saved(event, SHELL));
    case 'asset':
      return event.respondWith(saved(event, ASSETS));
    case 'skip':
      return;
  }
});

/**
 * Network page, else the installed app, never replaced here. The network's may be a newer build, or
 * not the app (box art tab).
 */
async function page(request: Request): Promise<Response> {
  try {
    return await Promise.race([
      fetch(request),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('slow')), PAGE_TIMEOUT_MS)),
    ]);
  } catch {
    return (await caches.match('/', { ...MATCH, cacheName: SHELL })) ?? Response.error();
  }
}

/** Whether an untrusted answer holds `field`, not a GraphQL error. */
async function holds(response: Response, field: string): Promise<boolean> {
  try {
    const body: unknown = await response.json();
    return (
      typeof body === 'object' &&
      body !== null &&
      'data' in body &&
      typeof body.data === 'object' &&
      body.data !== null &&
      (body.data as Record<string, unknown>)[field] != null
    );
  } catch {
    return false;
  }
}

/**
 * Games or cards query: network within PAGE_TIMEOUT_MS, else saved under `key`. Late answers are
 * still saved. Only answers with `field` count, so errors never replace good copies. With nothing
 * saved, or `cache: 'reload'` (owner edits), wait it out.
 */
async function kept(
  event: FetchEvent,
  key: string,
  field: string,
  save: (answer: Response) => Promise<void>,
): Promise<Response> {
  const saved = () => caches.match(key, { cacheName: GAMES });
  // Saved however late it comes: a slow answer served the old copy this
  // time, and is the copy next time.
  const fresh = fetch(event.request).then(async (response) => {
    const good = response.ok && (await holds(response.clone(), field));
    if (good) {
      const copy = response.clone();
      event.waitUntil(save(copy));
    }
    return { response, good };
  });
  event.waitUntil(
    fresh.then(
      () => undefined,
      () => undefined,
    ),
  );
  if (event.request.cache === 'reload') return (await fresh).response;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { response, good } = await Promise.race([
      fresh,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('slow')), PAGE_TIMEOUT_MS);
      }),
    ]);
    return good ? response : (fromCache(await saved()) ?? response);
  } catch {
    // Offline, fresh has failed and respondWith gets a network error.
    return fromCache(await saved()) ?? (await fresh).response;
  } finally {
    clearTimeout(timer);
  }
}

/** The saved answer marked `X-From-Cache`, or none. */
function fromCache(copy: Response | undefined): Response | undefined {
  if (!copy) return undefined;
  const headers = new Headers(copy.headers);
  headers.set('X-From-Cache', '1');
  return new Response(copy.body, { status: copy.status, statusText: copy.statusText, headers });
}

/** Saves a good cards answer. */
async function saveCards(answer: Response): Promise<void> {
  await (await caches.open(GAMES)).put(CARDS_KEY, answer);
}

/** Saves a good games answer and its art (1.7 MB, saveArt), pruning. Art failures retry next time. */
async function saveAnswer(answer: Response): Promise<void> {
  await (await caches.open(GAMES)).put(GAMES_KEY, answer);
  named = null;
  const now = await files();
  if (now) {
    await saveArt(now, caches, (url) => fetch(url, { mode: 'cors' })).catch(() => fail('art-save'));
  }
}

/**
 * Saved copy, else network (saved in background), else any cache. That covers a waiting build's
 * shell (reload after deploy) and older reader files (shell.ts).
 */
async function saved(event: FetchEvent, cacheName: string): Promise<Response> {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request, MATCH);
  if (hit) return hit;
  let response: Response;
  try {
    response = await fetch(event.request);
  } catch (error) {
    const elsewhere = await caches.match(event.request, MATCH);
    if (elsewhere) return elsewhere;
    throw error;
  }
  if (response.ok) {
    const url = new URL(event.request.url).pathname;
    event.waitUntil(cache.put(event.request, response.clone()).catch(() => fail('cache-write', url)));
  }
  return response;
}

/**
 * Tells a waiting or installing build a rulebook is saved, so it completes its reader (heal). Else
 * it could activate offline without its pdf.js worker. Unsupported browsers leave it to healReader.
 */
function tellNewer() {
  for (const worker of [self.registration.installing, self.registration.waiting]) {
    try {
      worker?.postMessage({ type: READER_MESSAGE });
    } catch {
      // healReader completes it once active, online.
    }
  }
}

// Reader healing (healReader), run once; older shells go after unless a newer build is arriving.
let healing: Promise<void> | null = null;
function heal(): Promise<void> {
  const newest = () => !self.registration.installing && !self.registration.waiting;
  healing ??= healReader(BUILD, caches)
    .then(() => (newest() ? pruneShells(BUILD, caches) : undefined))
    .catch(() => fail('heal'))
    .finally(() => {
      healing = null;
    });
  return healing;
}
// The rulebook being read, in memory, so range requests don't reread the cache.
let open: { path: string; body: Blob; type: string } | null = null;

/**
 * A rulebook from its copy or network. The Cache API can't store ranges, so it's kept whole. Small
 * ones save on first open unless data saver; large ones never. Warm requests
 * save nothing.
 */
async function rulebook(event: FetchEvent): Promise<Response> {
  // A warm address carries a mark; copy, save and network use the plain one.
  const warm = new URL(event.request.url).searchParams.has(WARM_PARAM);
  const path = withoutWarm(event.request.url);
  const request = warm ? new Request(path, event.request) : event.request;
  if (open?.path !== path) {
    const copy = await savedRulebook(path, self.location.origin, caches);
    open = copy ? { path, body: await copy.blob(), type: copy.headers.get('Content-Type') ?? 'application/pdf' } : null;
    // A saved rulebook opened: its reader, if an update left it incomplete.
    if (open) event.waitUntil(heal());
  }
  if (open) return fromCopy(request, open.body, open.type);
  const response = await fetch(request);
  // Decided before the page has the answer, so a page that asks after its
  // HEAD (useOfflineSave) hears of the save.
  if (savesOnOpen(event.request, response, savingData(self.navigator))) event.waitUntil(saving.save(path));
  return response;
}

function fromCopy(request: Request, body: Blob, type: string): Response {
  const size = body.size;
  const range = parseRange(request.headers.get('Range'), size);
  if (range === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  if (range) {
    const part = request.method === 'HEAD' ? null : body.slice(range.start, range.end + 1);
    return new Response(part, { status: 206, headers: rangeHeaders(range, size, type) });
  }
  // Content-Length is the file's, not the network's (which may have been
  // compressed in transit).
  const headers = { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' };
  return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
}
