// What the service worker (sw.ts) keeps in its caches, and when: the app
// saved at install, the rulebook reader's files, the rulebooks saved one by
// one, and what an update clears away. Written against CacheStorage (whose
// Cache.addAll does the fetching) and a fetch passed in, so tests drive it
// with fakes (src/__tests__/swShell.test.ts).
import { GAMES_KEY } from '../utils/offline';

/** One build's saved app, as vite.config.ts writes it into sw.js. */
export interface Build {
  /** The name of its shell cache. */
  shell: string;
  /** Saved at install. */
  precache: readonly string[];
  /** The rulebook reader's own files (utils/precache.ts): pdf.js's worker and decoders. */
  reader: readonly string[];
}

/**
 * The files the games answer says are in storage (#384), read from the last
 * good answer the worker saved (savedFiles): the answer is the one place
 * their hashes are, as the files are no longer in the build. A saved
 * rulebook is kept while its hash is the answer's; a box art's address names
 * its hash, so it is kept while the answer names the address.
 */
export interface Files {
  /** Each rulebook's address in full (absolute), and the hash of its PDF. */
  rulebooks: Readonly<Record<string, string>>;
  /** Each box art's address in full, and the hash of its picture. */
  art: Readonly<Record<string, string>>;
  /** The same by path on its host (`/rules/azul.pdf`), which is how a saved copy is found whichever host it was saved from. */
  rulebookPaths: ReadonlyMap<string, string>;
  artPaths: ReadonlySet<string>;
}

/** Where the worker finds the files (savedFiles, or a fake): none until an answer that names them is saved. */
export type FilesSource = () => Promise<Files | null>;

/** Every build's shell cache is named this, then its version. */
export const SHELL_PREFIX = 'gameroom-shell-';
/** Files fetched along the way; outlives a build. */
export const ASSETS = 'gameroom-assets';
/** Rulebooks saved: small ones once opened, any when asked; outlives a build. */
export const RULEBOOKS = 'gameroom-rulebooks';
/** The games query's last answer (sw.ts's games()), kept across builds. */
export const GAMES = 'gameroom-games';
/** A saved rulebook's contents hash, from the games answer that was current when it was saved. */
export const RULEBOOK_VERSION = 'X-Rulebook-Version';
/** Where box art is in storage, and where the site served it itself before (#384). */
const ART = '/art/';
const OLD_ART = '/images/';
// A module script asks with an Origin header and the server may answer
// Vary: Origin, which a copy saved without one would never match.
export const MATCH = { ignoreVary: true } as const;

const pathOf = (request: Request) => new URL(request.url).pathname;

/**
 * Where a rulebook saved before the files moved to storage (#384) is kept:
 * the same path on this site, which is the path on the store too. Null for
 * an address already on this site, which has no other key. A saved copy of
 * either is the rulebook's, so a visitor's saved PDFs read offline after the
 * move and are dropped only once their hash differs from the answer's.
 */
export function legacyKey(url: string, origin: string): string | null {
  try {
    const parsed = new URL(url, origin);
    // A `mailto:` or the like has no path to look under.
    return parsed.origin === origin || !parsed.pathname.startsWith('/') ? null : parsed.pathname;
  } catch {
    return null;
  }
}

/** A saved rulebook, under its address or the one it had before the files moved. */
export async function savedRulebook(path: string, origin: string, caches: CacheStorage): Promise<Response | undefined> {
  const cache = await caches.open(RULEBOOKS);
  const legacy = legacyKey(path, origin);
  return (await cache.match(path, MATCH)) ?? (legacy === null ? undefined : await cache.match(legacy, MATCH));
}

const stringIn = (v: unknown): v is string => typeof v === 'string' && v !== '';

/**
 * A file's address in full, as `origin` resolves it: the answer may give one
 * on this site as a path, and a request, a saved copy's key and the page's
 * message each spell it their own way. An address that isn't one is itself.
 */
function absolute(url: string, origin: string): string {
  try {
    return new URL(url, origin).href;
  } catch {
    return url;
  }
}

/**
 * The files a games answer names (`answer`, the parsed body of a saved
 * response: untrusted), or null when it names none with a hash, an answer
 * from before the files moved to storage or one from before the indexing
 * run: the worker then keeps everything it has, rather than prune against a
 * list that was never there. `origin` resolves an address given as a path.
 */
export function filesIn(answer: unknown, origin: string): Files | null {
  const games = (answer as { data?: { games?: { collection?: unknown; wishlist?: unknown } } } | null)?.data?.games;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const rulebooks: Record<string, string> = {};
  const art: Record<string, string> = {};
  for (const game of [...list(games?.collection), ...list(games?.wishlist)] as Array<Record<string, unknown> | null>) {
    const image = game?.art as { url?: unknown; hash?: unknown } | null | undefined;
    if (image && stringIn(image.url) && stringIn(image.hash)) art[absolute(image.url, origin)] = image.hash;
    for (const book of list(game?.rulebooks) as Array<{ url?: unknown; hash?: unknown } | null>) {
      if (book && stringIn(book.url) && stringIn(book.hash)) rulebooks[absolute(book.url, origin)] = book.hash;
    }
  }
  const pathOfUrl = (url: string) => {
    try {
      return new URL(url).pathname;
    } catch {
      return url;
    }
  };
  if (Object.keys(rulebooks).length === 0 && Object.keys(art).length === 0) return null;
  return {
    rulebooks,
    art,
    rulebookPaths: new Map(Object.entries(rulebooks).map(([url, hash]) => [pathOfUrl(url), hash])),
    artPaths: new Set(Object.keys(art).map(pathOfUrl)),
  };
}

/** The files the last good games answer saved names, or null where there is none or it names none (filesIn). */
export async function savedFiles(caches: CacheStorage, origin: string): Promise<Files | null> {
  try {
    const hit = await caches.match(GAMES_KEY, { cacheName: GAMES });
    return hit ? filesIn(await hit.json(), origin) : null;
  } catch {
    return null;
  }
}

async function hasRulebooks(caches: CacheStorage): Promise<boolean> {
  return (await (await caches.open(RULEBOOKS)).keys()).length > 0;
}

/**
 * Saves the build's app. A visitor with rulebooks saved gets this build's
 * reader for them too, while there is a network to fetch it.
 */
export async function install(build: Build, caches: CacheStorage): Promise<void> {
  const reader = (await hasRulebooks(caches)) ? build.reader : [];
  await (await caches.open(build.shell)).addAll(['/', ...build.precache, ...reader]);
}

/** Whether every one of the reader's files is in the build's shell. */
export async function readerSaved(build: Build, caches: CacheStorage): Promise<boolean> {
  const shell = await caches.open(build.shell);
  for (const path of build.reader) {
    if (!(await shell.match(path, MATCH))) return false;
  }
  return true;
}

/**
 * Saves the reader's files not in the build's shell yet. The worker fetches
 * a decoder only when a page needs it, so a rulebook read online in part
 * would otherwise reach a page offline whose images can't be decoded.
 */
export async function saveReader(build: Build, caches: CacheStorage): Promise<void> {
  const shell = await caches.open(build.shell);
  const missing: string[] = [];
  for (const path of build.reader) {
    if (!(await shell.match(path, MATCH))) missing.push(path);
  }
  await shell.addAll(missing);
}

/**
 * Deletes older builds' shells, unless a saved rulebook still needs the
 * reader one of them holds: this build's isn't complete (an update that
 * activated offline, after a rulebook was first saved under the old build).
 * The service worker finds a file in them when the network can't give it.
 * Only for the newest build: every other shell is taken for an older one's,
 * and a newer build's waiting to take over must stay.
 */
export async function pruneShells(build: Build, caches: CacheStorage): Promise<void> {
  if ((await hasRulebooks(caches)) && !(await readerSaved(build, caches))) return;
  for (const key of await caches.keys()) {
    if (key.startsWith(SHELL_PREFIX) && key !== build.shell) await caches.delete(key);
  }
}

/**
 * Deletes what the answer contradicts: a saved rulebook the answer names with
 * a different hash (its file has changed), and box art at an address the
 * answer doesn't name,
 * including the art the site served itself before the files moved to storage
 * (`/images/`). With no `files` (null: no answer that names any, so nothing
 * to compare with) it deletes nothing, as a saved copy is worth more than a
 * guess about it.
 */
export async function pruneFiles(files: Files | null, caches: CacheStorage): Promise<void> {
  if (files === null) return;
  const rulebooks = await caches.open(RULEBOOKS);
  for (const request of await rulebooks.keys()) {
    // Only a different hash condemns a copy: an answer with none for this
    // path (a partly indexed one, a file not seen yet) says nothing against it.
    const hash = files.rulebookPaths.get(pathOf(request));
    const copy = await rulebooks.match(request);
    if (hash !== undefined && copy?.headers.get(RULEBOOK_VERSION) !== hash) await rulebooks.delete(request);
  }
  const assets = await caches.open(ASSETS);
  for (const request of await assets.keys()) {
    const path = pathOf(request);
    if ((path.startsWith(ART) && !files.artPaths.has(path)) || path.startsWith(OLD_ART)) await assets.delete(request);
  }
}

/**
 * Makes the build's the saved app, clearing what older builds left, and what
 * the games answer no longer names (pruneFiles). It fetches nothing:
 * requests wait while a worker activates. A reader left incomplete is
 * healReader's to finish.
 */
export async function activate(build: Build, caches: CacheStorage, files: Files | null): Promise<void> {
  await pruneFiles(files, caches);
  await pruneShells(build, caches);
  // Older builds' code (hashed names this build won't ask for) and pdf.js's
  // files fetched along the way, whose names don't change with its version.
  const assets = await caches.open(ASSETS);
  for (const request of await assets.keys()) {
    if (/^\/(assets|pdfjs)\//.test(pathOf(request))) await assets.delete(request);
  }
}

/**
 * Saves every box art the answer names, fetched with CORS (the storage
 * allows it) so the copy is a real response, not an opaque one that costs
 * far more of the device's quota. One already saved isn't fetched again (its
 * address names its contents), and one that can't be had now is left for the
 * next answer. Then clears what the answer no longer names (pruneFiles).
 */
export async function saveArt(
  files: Files,
  caches: CacheStorage,
  fetcher: (url: string) => Promise<Response>,
): Promise<void> {
  const assets = await caches.open(ASSETS);
  await Promise.allSettled(
    Object.keys(files.art).map(async (url) => {
      if (await assets.match(url, MATCH)) return;
      const response = await fetcher(url);
      if (response.ok) await assets.put(url, response);
    }),
  );
  await pruneFiles(files, caches);
}

/**
 * Completes the reader for the saved rulebooks, if an update left it
 * incomplete (a rulebook first saved while the old build ran filled the old
 * shell's); the older shells can go after (pruneShells). Rejects with no
 * network. Without saved rulebooks there is nothing to do. Run by a build
 * waiting to take over too, told of the save (READER_MESSAGE): once active
 * it may be offline, and its app asks for its own pdf.js worker, under a
 * name no older shell has.
 */
export async function healReader(build: Build, caches: CacheStorage): Promise<void> {
  if (!(await hasRulebooks(caches)) || (await readerSaved(build, caches))) return;
  await saveReader(build, caches);
}

/**
 * Saves a rulebook whole (the Cache API keeps no byte ranges, so sw.ts cuts
 * them from the whole file), marked with the hash the games answer gives it
 * (`files`), then the reader's files (`reader`, by default saveReader), so it
 * reads offline from any page. A rulebook already saved, under its address or
 * the one it had before the files moved (savedRulebook), isn't fetched again,
 * only the reader completed. Rejects if either can't be had.
 */
export async function saveRulebook(
  path: string,
  build: Build,
  caches: CacheStorage,
  fetcher: (path: string) => Promise<Response>,
  files: FilesSource,
  origin: string,
  reader: () => Promise<void> = () => saveReader(build, caches),
): Promise<void> {
  const rulebooks = await caches.open(RULEBOOKS);
  if (!(await savedRulebook(path, origin, caches))) {
    const response = await fetcher(path);
    if (response.status !== 200) throw new Error(`${path}: ${response.status}`);
    const headers = new Headers(response.headers);
    headers.set(RULEBOOK_VERSION, (await files())?.rulebooks[absolute(path, origin)] ?? '');
    await rulebooks.put(path, new Response(await response.arrayBuffer(), { status: 200, headers }));
  }
  await reader();
}

/**
 * What the rules page sends the service worker about a rulebook on screen
 * (src/pdfjs/saved.ts, which writes the type out again since the two share
 * no code): where it stands on this device, and with `save`, to save it
 * (its Save for offline button). Answered on the MessagePort sent with it.
 */
export const SAVE_MESSAGE = 'gameroom-rulebook';
interface SaveRequest {
  type: typeof SAVE_MESSAGE;
  path: string;
  save: boolean;
}

/**
 * What the worker running the app sends a newer build's, installed and
 * waiting to take over (or still installing), once it has saved a rulebook:
 * a build installed with no rulebook saved has no reader in its shell, and
 * completes it on hearing this (healReader), while there is a network.
 */
export const READER_MESSAGE = 'gameroom-reader';

/**
 * What the worker tells the page when something it does fails (#360): the
 * page reports it to Sentry, which the worker can't load. The page's
 * src/client/swFailures.ts writes these words again, a test holding the
 * two equal.
 */
export const FAILURE_MESSAGE = 'gameroom-failure';
export const FAILURE_KINDS = ['install', 'cache-write', 'art-save', 'heal', 'rulebook-save'] as const;
export type FailureKind = (typeof FAILURE_KINDS)[number];
export function isReaderMessage(message: unknown): boolean {
  return (message as { type?: unknown } | null)?.type === READER_MESSAGE;
}

/**
 * Each answer on the port: 'saved', or 'unsaved' when not asked to save it;
 * else 'saving', then how the save ended (one the service worker began on
 * its own, on a small rulebook's first open, too): 'saved', 'full' when the
 * browser has no room left for the site, or 'failed'.
 */
type SaveState = 'saved' | 'unsaved' | 'saving' | SaveOutcome;
/** How a save ends. */
type SaveOutcome = 'saved' | 'failed' | 'full';
export interface SaveReply {
  path: string;
  state: SaveState;
}

/** The service worker's saving of rulebooks: on first open, or asked by the rules page. */
export interface Saver {
  /** Saves a rulebook, or joins the save under way, resolving to how it ended. */
  save(path: string): Promise<SaveOutcome>;
  /** Answers a page's message (SaveRequest) through `reply`; anything else, or an address the games answer doesn't give a rulebook, gets no answer. */
  answer(message: unknown, reply: (answer: SaveReply) => void): Promise<void>;
}

/** Whether a save failed for want of room: the Cache API's quota error. */
const isFull = (error: unknown) => (error as { name?: unknown } | null)?.name === 'QuotaExceededError';

/** `saved` is told of each save that ends saved, once however many asked for it. */
export function saver(
  build: Build,
  caches: CacheStorage,
  fetcher: (path: string) => Promise<Response>,
  files: FilesSource,
  origin: string,
  saved: (path: string) => void = () => {},
  failed: (path: string) => void = () => {},
): Saver {
  // One save per rulebook, however many requests and pages ask for it.
  const saving = new Map<string, Promise<SaveOutcome>>();
  // And one saving of the reader's files, however many rulebooks are saved
  // at once: each would otherwise fetch the files none has saved yet.
  let readerSaving: Promise<void> | null = null;
  const reader = () => {
    readerSaving ??= saveReader(build, caches).finally(() => {
      readerSaving = null;
    });
    return readerSaving;
  };
  const save = (path: string) => {
    let done = saving.get(path);
    if (!done) {
      done = saveRulebook(path, build, caches, fetcher, files, origin, reader)
        .then(
          (): SaveOutcome => {
            saved(path);
            return 'saved';
          },
          (error: unknown): SaveOutcome => {
            if (isFull(error)) return 'full';
            failed(path);
            return 'failed';
          },
        )
        .finally(() => saving.delete(path));
      saving.set(path, done);
    }
    return done;
  };
  const isRequest = (message: unknown): message is SaveRequest => {
    const m = message as Partial<SaveRequest> | null;
    return (
      typeof m === 'object' &&
      m !== null &&
      m.type === SAVE_MESSAGE &&
      typeof m.save === 'boolean' &&
      typeof m.path === 'string'
    );
  };
  return {
    save,
    async answer(message, reply) {
      if (!isRequest(message)) return;
      const { path } = message;
      // Only a rulebook the games answer names.
      if (!Object.hasOwn((await files())?.rulebooks ?? {}, absolute(path, origin))) return;
      if (!saving.has(path) && (await savedRulebook(path, origin, caches))) return reply({ path, state: 'saved' });
      // Asked again after the wait: a save may have begun meanwhile.
      const done = saving.get(path) ?? (message.save ? save(path) : null);
      if (!done) return reply({ path, state: 'unsaved' });
      reply({ path, state: 'saving' });
      reply({ path, state: await done });
    },
  };
}
