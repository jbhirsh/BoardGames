// Whether a rulebook is saved here, for warming (documents.ts) and the rules page's notice.
// Separate so that page needn't load pdf.js.

// RULEBOOKS from src/sw/shell.ts, duplicated since the service worker shares no code
// (vite.config.ts).
const SAVED = 'gameroom-rulebooks';

/** How long a HEAD for a rulebook is given before the network counts as gone. */
export const PROBE_MS = 5000;

/** What a saved check reads of the browser: online, and the service worker. */
export interface Online {
  onLine: boolean;
  serviceWorker?: { controller: unknown };
}

/**
 * A pre-storage (#384) saved copy's path on this site; the worker serves it while its hash matches
 * (legacyKey, src/sw/shell.ts). Null for on-site addresses.
 */
function legacyKey(src: string): string | null {
  try {
    const url = new URL(src, location.href);
    return url.origin === location.origin || !url.pathname.startsWith('/') ? null : url.pathname;
  } catch {
    return null;
  }
}

/** What a saved check asks of the cache storage. */
export interface SavedFiles {
  match: CacheStorage['match'];
}

/**
 * Whether the worker has it saved (free, offline), at either address. Without a controlling worker,
 * none counts. Matches as MATCH in src/sw/shell.ts.
 */
export async function savedCopy(
  src: string,
  nav: Online = navigator,
  store: SavedFiles | undefined = (globalThis as { caches?: CacheStorage }).caches,
): Promise<boolean> {
  if (!store || !nav.serviceWorker?.controller) return false;
  const legacy = legacyKey(src);
  try {
    for (const key of legacy === null ? [src] : [src, legacy]) {
      if ((await store.match(key, { cacheName: SAVED, ignoreVary: true })) !== undefined) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * The rulebook's HEAD, or null: failed, timed out after `ms` (dead Wi-Fi hangs), or `signal`
 * aborted.
 */
export function head(
  src: string,
  signal?: AbortSignal,
  probe: typeof fetch = (...args) => fetch(...args),
  ms = PROBE_MS,
): Promise<Response | null> {
  return new Promise((resolve) => {
    const controller = new AbortController();
    const settle = (res: Response | null) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', giveUp);
      resolve(res);
    };
    // Settled at once, whether or not the request heeds the abort.
    const giveUp = () => {
      controller.abort();
      settle(null);
    };
    const timer = setTimeout(giveUp, ms);
    if (signal?.aborted) return giveUp();
    signal?.addEventListener('abort', giveUp);
    probe(src, { method: 'HEAD', signal: controller.signal }).then(settle, () => settle(null));
  });
}

/**
 * Whether a failed rulebook is unreachable: unsaved and offline or network silent (`reached`: own
 * HEAD, or the rules page's). Then its links go too.
 */
export async function outOfReach(
  src: string,
  reached: () => Promise<boolean> = async () => (await head(src)) !== null,
  nav: Online = navigator,
  store: SavedFiles | undefined = (globalThis as { caches?: CacheStorage }).caches,
): Promise<boolean> {
  if (await savedCopy(src, nav, store)) return false;
  if (!nav.onLine) return true;
  return !(await reached());
}

/**
 * Rulebooks under this size save on first open (SAVE_ON_OPEN_BELOW, utils/offline.ts, copied). The
 * page only needs it for messaging.
 */
export const SAVE_ON_OPEN_BELOW = 3_000_000;

/**
 * Whether opening leaves it unsaved: too large (`bytes`, null if unknown), or data saver
 * (savingData, utils/offline.ts).
 */
export function waitsForSave(bytes: number | null, nav: object = navigator): boolean {
  return (
    (bytes ?? 0) >= SAVE_ON_OPEN_BELOW || (nav as { connection?: { saveData?: unknown } }).connection?.saveData === true
  );
}

// The message the service worker answers about a rulebook (SAVE_MESSAGE in
// src/sw/shell.ts), written out here likewise.
const SAVE_MESSAGE = 'gameroom-rulebook';

/**
 * The worker's SaveState (src/sw/shell.ts): 'saved', 'unsaved', or 'saving' then 'saved', 'full' or
 * 'failed'.
 */
export type SaveState = 'saved' | 'unsaved' | 'saving' | 'failed' | 'full';

/** The service worker in charge of the page, as far as telling it goes. */
export interface Controller {
  postMessage(message: unknown, transfer: Transferable[]): void;
}

/**
 * Asks the worker a rulebook's state, saving with `save` (reader files too). `heard` gets answers;
 * only 'saving' is followed. Returns an unsubscribe.
 */
export function askWorker(
  worker: Controller,
  src: string,
  save: boolean,
  heard: (state: SaveState) => void,
): () => void {
  const { port1, port2 } = new MessageChannel();
  // Closed, a port may still hand over what was already on its way.
  let open = true;
  const stop = () => {
    open = false;
    port1.close();
  };
  port1.onmessage = (event: MessageEvent<{ path: string; state: SaveState }>) => {
    if (!open || event.data.path !== src) return;
    if (event.data.state !== 'saving') stop();
    heard(event.data.state);
  };
  worker.postMessage({ type: SAVE_MESSAGE, path: src, save }, [port2]);
  return stop;
}
