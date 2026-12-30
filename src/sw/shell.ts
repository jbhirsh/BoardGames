// What sw.ts caches and when: installed app, reader files, saved rulebooks, update cleanup. Uses
// CacheStorage and injected fetch, so tests use fakes (src/__tests__/swShell.test.ts).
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
 * Stored files (#384) from the last good games answer (savedFiles), the only source of hashes.
 * Rulebooks are kept while hashes match; art while its hashed address is named.
 */
export interface Files {
  /** Each rulebook's address in full (absolute), and the hash of its PDF. */
  rulebooks: Readonly<Record<string, string>>;
  /** Each box art's address in full, and the hash of its picture. */
  art: Readonly<Record<string, string>>;
  /** By path too (`/rules/azul.pdf`), finding copies saved from any host. */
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
/** The games and cards queries' last answers (sw.ts's kept()), kept across builds. */
export const GAMES = 'gameroom-games';
/** A saved rulebook's contents hash, from the games answer that was current when it was saved. */
export const RULEBOOK_VERSION = 'X-Rulebook-Version';
/** Where box art is in storage, and where the site served it itself before (#384). */
const ART = '/art/';
const OLD_ART = '/images/';
// Module scripts send Origin; a Vary: Origin reply would never match a copy saved without it.
export const MATCH = { ignoreVary: true } as const;

const pathOf = (request: Request) => new URL(request.url).pathname;

/**
 * A pre-storage (#384) rulebook's same path on this site, or null. Either copy counts, so saved
 * PDFs survive the move until hashes differ.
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
 * An address resolved against `origin`, since answers, requests and messages spell it differently.
 * Invalid ones stay.
 */
function absolute(url: string, origin: string): string {
  try {
    return new URL(url, origin).href;
  } catch {
    return url;
  }
}

/**
 * Files an untrusted answer names, or null without hashes (pre-storage or unindexed), so the worker
 * keeps everything. `origin` resolves paths.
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
 * Saves missing reader files, since decoders load on demand and a partly read rulebook would fail
 * offline.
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
 * Deletes older shells unless a saved rulebook still needs a reader they hold (this build's
 * incomplete after offline activation). Newest build only; a waiting newer shell must stay.
 */
export async function pruneShells(build: Build, caches: CacheStorage): Promise<void> {
  if ((await hasRulebooks(caches)) && !(await readerSaved(build, caches))) return;
  for (const key of await caches.keys()) {
    if (key.startsWith(SHELL_PREFIX) && key !== build.shell) await caches.delete(key);
  }
}

/**
 * Deletes what the answer contradicts: rulebooks with changed hashes, unnamed art, including old
 * `/images/` art. With null `files`, deletes nothing: copies beat guesses.
 */
export async function pruneFiles(files: Files | null, caches: CacheStorage): Promise<void> {
  if (files === null) return;
  const rulebooks = await caches.open(RULEBOOKS);
  for (const request of await rulebooks.keys()) {
    // Only a different hash condemns; a missing one (partial indexing) doesn't.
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
  // Older builds' hashed code and pdf.js's files, whose names don't change with versions.
  const assets = await caches.open(ASSETS);
  for (const request of await assets.keys()) {
    if (/^\/(assets|pdfjs)\//.test(pathOf(request))) await assets.delete(request);
  }
}

/**
 * Saves every named box art with CORS (opaque copies cost more quota). Skips saved ones, retries
 * failures next time, then pruneFiles.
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
 * Completes the reader for saved rulebooks after an update, so old shells can go. Rejects offline.
 * A waiting build runs it too (READER_MESSAGE), as once active it may be offline.
 */
export async function healReader(build: Build, caches: CacheStorage): Promise<void> {
  if (!(await hasRulebooks(caches)) || (await readerSaved(build, caches))) return;
  await saveReader(build, caches);
}

/** What saving a rulebook works with: the build, the caches, and how its files are fetched and named. */
export interface SaveDeps {
  build: Build;
  caches: CacheStorage;
  fetcher: (path: string) => Promise<Response>;
  files: FilesSource;
  origin: string;
}

/**
 * Saves a rulebook whole (no byte ranges in Cache API) marked with its `files` hash, plus `reader`.
 * Saved copies, either address, aren't refetched. Rejects if unavailable.
 */
export async function saveRulebook(path: string, deps: SaveDeps, reader?: () => Promise<void>): Promise<void> {
  const { build, caches, fetcher, files, origin } = deps;
  const rulebooks = await caches.open(RULEBOOKS);
  if (!(await savedRulebook(path, origin, caches))) {
    // Named before the fetch: an answer arriving meanwhile would mark old bytes with its new hash.
    const hash = (await files())?.rulebooks[absolute(path, origin)] ?? '';
    const response = await fetcher(path);
    if (response.status !== 200) throw new Error(`${path}: ${response.status}`);
    const headers = new Headers(response.headers);
    headers.set(RULEBOOK_VERSION, hash);
    await rulebooks.put(path, new Response(await response.arrayBuffer(), { status: 200, headers }));
  }
  await (reader ? reader() : saveReader(build, caches));
}

/**
 * The rules page's message about the shown rulebook (copied in src/pdfjs/saved.ts): its state, or
 * `save`. Answered on the sent MessagePort.
 */
export const SAVE_MESSAGE = 'gameroom-rulebook';
interface SaveRequest {
  type: typeof SAVE_MESSAGE;
  path: string;
  save: boolean;
}

/**
 * Sent by the active worker to a newer waiting or installing one after saving a rulebook: complete
 * your reader (healReader).
 */
export const READER_MESSAGE = 'gameroom-reader';

/**
 * The worker's failure report to the page for Sentry (#360), copied in src/client/swFailures.ts; a
 * test holds them equal.
 */
export const FAILURE_MESSAGE = 'gameroom-failure';
export const FAILURE_KINDS = ['install', 'cache-write', 'art-save', 'heal', 'rulebook-save'] as const;
export type FailureKind = (typeof FAILURE_KINDS)[number];
export function isReaderMessage(message: unknown): boolean {
  return (message as { type?: unknown } | null)?.type === READER_MESSAGE;
}

/**
 * Port answers: 'saved' or 'unsaved' (not asked); else 'saving', then 'saved', 'full' or 'failed',
 * including self-started saves.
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
  /** Answers SaveRequest via `reply`; other messages or unknown rulebook addresses get none. */
  answer(message: unknown, reply: (answer: SaveReply) => void): Promise<void>;
}

/** Whether a save failed for want of room: the Cache API's quota error. */
const isFull = (error: unknown) => (error as { name?: unknown } | null)?.name === 'QuotaExceededError';

/** `saved` is told of each save that ends saved, once however many asked for it. */
export function saver(
  deps: SaveDeps,
  { saved = () => {}, failed = () => {} }: { saved?: (path: string) => void; failed?: (path: string) => void } = {},
): Saver {
  const { build, caches, files, origin } = deps;
  // One save per rulebook, however many requests and pages ask for it.
  const saving = new Map<string, Promise<SaveOutcome>>();
  // One reader-file save for concurrent rulebooks, avoiding duplicate fetches.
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
      done = saveRulebook(path, deps, reader)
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
