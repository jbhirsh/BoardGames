// The service worker's (src/sw/sw.ts) request handling and byte-range math, free of worker globals
// for testing.

/** How the service worker answers a request. */
export type Route =
  /** Left to the browser: the API (but the games and cards queries), other sites, anything not GET or HEAD. */
  | 'skip'
  /** The games query over GET: the network when it answers in time, the last answer saved when not. */
  | 'games'
  /** The stored cards' query, kept the same way. */
  | 'cards'
  /** A page: the network when there is one, the saved app when not. */
  | 'page'
  /** A rulebook, on this site or in storage: the saved copy once it has been opened, ranges and all. */
  | 'rulebook'
  /** The build's saved app (install, or reader files): copy first. */
  | 'shell'
  /** Other files (art, later chunks, other pdf.js): saved as fetched. */
  | 'asset';

/** The parts of a Request the route depends on. */
export interface RouteRequest {
  url: string;
  method: string;
  mode: string;
}

/**
 * Marks warm range requests, answered without saving the whole file. A query, not a header, which
 * would preflight and may be refused; the worker removes it before fetching.
 */
export const WARM_PARAM = 'warm';

/** Whether a rulebook request may have the service worker save the whole file: any but a warm one. */
export function savesRulebook(request: Pick<Request, 'url'>): boolean {
  return !new URL(request.url).searchParams.has(WARM_PARAM);
}

/** A rulebook's address without the warm mark: what is fetched, and what a saved copy is kept under. */
export function withoutWarm(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.delete(WARM_PARAM);
  return parsed.href;
}

/**
 * Save on first open below 3 decimal MB (as formatSize shows). 38 of 58 rulebooks qualify, none
 * between 3 MB and 3 MiB. Larger (up to 16 MB) would cost mobile data unasked, which byte ranges
 * (#136) avoid.
 */
export const SAVE_ON_OPEN_BELOW = 3_000_000;

/** The parts of a Response the save on open depends on. */
export interface SizedResponse {
  status: number;
  headers: Pick<Headers, 'get'>;
}

/**
 * Whole size from a 206 Content-Range or 200 Content-Length; null otherwise (e.g. `/*`, unsized
 * compression).
 */
export function rulebookSize({ status, headers }: SizedResponse): number | null {
  let size: string | undefined;
  if (status === 206) size = /^bytes \d+-\d+\/(\d+)$/.exec(headers.get('Content-Range') ?? '')?.[1];
  else if (status === 200) size = /^\d+$/.exec(headers.get('Content-Length') ?? '')?.[0];
  return size === undefined ? null : Number(size);
}

/**
 * Whether opening saves unasked: allowed, under SAVE_ON_OPEN_BELOW, no data saver. Unknown sizes
 * wait.
 */
export function savesOnOpen(request: Pick<Request, 'url'>, response: SizedResponse, saveData: boolean): boolean {
  if (saveData || !savesRulebook(request)) return false;
  const size = rulebookSize(response);
  return size !== null && size < SAVE_ON_OPEN_BELOW;
}

/**
 * Whether data saving is requested (Network Information API; Chromium only, workers too).
 * Elsewhere, only the size limit applies.
 */
export function savingData(navigator: object): boolean {
  return (navigator as { connection?: { saveData?: unknown } }).connection?.saveData === true;
}

const RULEBOOK = /^\/rules\/[^/]+\.pdf$/;
const GAMES_PATH = '/api/graphql';

/**
 * A Vercel Blob store address (#384), the one other host served. Any store: the worker shares no
 * code and no build input reliably names ours. Low risk: it saves only on request and prunes by the
 * answer.
 */
const STORE = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com$/;
const STORED_ART = /^\/art\/[^/]+\.webp$/;
/** A rulebook in the store: an imported one, or one the site found itself (`site/rules/`, #391). */
const STORED_RULEBOOK = /^(\/site)?\/rules\/[^/]+\.pdf$/;

/**
 * The last games answer's cache key, one across builds, so deploys keep it offline. No query
 * variables.
 */
export const GAMES_KEY = '/api/graphql?operationName=Games';
/** As GAMES_KEY, for the last cards answer. */
export const CARDS_KEY = '/api/graphql?operationName=ApprovedCards';
const ASSET = /^\/(assets|art|pdfjs)\//;

/**
 * Which of the service worker's strategies a request takes. `shell` lists the
 * paths kept in the build's saved app: the precache and the reader's files
 * (utils/precache.ts).
 */
export function routeFor({ url, method, mode }: RouteRequest, origin: string, shell: ReadonlySet<string>): Route {
  const { origin: from, pathname, searchParams } = new URL(url);
  if (from === origin && pathname === GAMES_PATH && method === 'GET') {
    const operation = searchParams.get('operationName');
    if (operation === 'Games') return 'games';
    return operation === 'ApprovedCards' ? 'cards' : 'skip';
  }
  const read = method === 'GET' || method === 'HEAD';
  if (STORE.test(from)) return storeRoute(pathname, method, read);
  if (from !== origin || pathname.startsWith('/api/')) return 'skip';
  // Rulebooks before pages: a new-tab citation is a navigation too.
  if (RULEBOOK.test(pathname) && read) return 'rulebook';
  if (method !== 'GET') return 'skip';
  if (mode === 'navigate') return 'page';
  if (shell.has(pathname)) return 'shell';
  return ASSET.test(pathname) ? 'asset' : 'skip';
}

/** The store's own files: its PDFs, read in ranges, and its box art. */
function storeRoute(pathname: string, method: string, read: boolean): Route {
  if (STORED_RULEBOOK.test(pathname) && read) return 'rulebook';
  return STORED_ART.test(pathname) && method === 'GET' ? 'asset' : 'skip';
}

/** One byte range, both ends inclusive, as HTTP counts them. */
export interface ByteRange {
  start: number;
  end: number;
}

/**
 * A `Range` header's span of `size`: null if none or invalid (send all), 'unsatisfiable' past end
 * (416). Only single pdf.js ranges; multi-range sends all.
 */
export function parseRange(header: string | null, size: number): ByteRange | null | 'unsatisfiable' {
  if (!header) return null;
  // `bytes=-` and a range ending before it starts aren't ranges at all.
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  const [, from, to] = match;
  if (from === '') {
    // The last n bytes.
    const n = Number(to);
    if (n === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(from);
  if (to !== '' && Number(to) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: to === '' ? size - 1 : Math.min(Number(to), size - 1) };
}

/** Headers for a 206 answering `range` out of a file of `size` bytes. */
export function rangeHeaders(range: ByteRange, size: number, type: string): Record<string, string> {
  return {
    'Content-Type': type,
    'Content-Length': String(range.end - range.start + 1),
    'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
    'Accept-Ranges': 'bytes',
  };
}
