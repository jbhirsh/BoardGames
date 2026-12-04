// A game's box art, fetched when the owner moves it off the wishlist (#384):
// a game on Coming Soon or the shelf must have its picture in the Blob store,
// or scripts/index-files.ts refuses every later run. So a move of a game with
// no art in the store takes BoardGameGeek's picture, full size, cuts it as
// scripts/fetch-box-art.ts cuts a cover with no pinned crop (coverArt.ts's
// cutCover, the same cut for both) and puts it at its fingerprinted path,
// and the move records that path and hash in its own UPDATE
// (api/_resolvers/moves.ts).
//
// Full size, as the script takes it: a game's `image` is the lookup's
// thumbnail (about 200 px, bgg.ts), which cut to 400 px would be blurred. So
// the picture is found by its BoardGameGeek image id, the `pic<id>` its
// thumbnail's link names, or, with no such link, the main image of the game's
// BoardGameGeek entry (`bggId`); BoardGameGeek's own images API
// (api.geekdo.com, an address built here from the number alone) then gives
// its `large` download (up to 1024 px), as the script reads it.
//
// Every address BoardGameGeek answers with is checked where it arrives: only
// its image host over https (BGG_IMG_RE). Nothing follows a redirect (one
// could lead anywhere), each request has its time and size capped, and the
// whole step shares one deadline (ART_BUDGET_MS). Each step that fails on
// BoardGameGeek's side throws an ArtFailure saying what, in words the owner
// reads, lasting (no such picture, or not a picture) or of the moment (no
// answer, a 5xx); storeFailure sorts the store's errors the same way.
//
// The outside calls (the lookup, the download, the store's write) and the
// image library (sharp, loaded on first need) are injected through ArtDeps,
// wrapped in phase() where api/_api.ts builds them; this module imports no
// Sentry.

import type * as Blob from '@vercel/blob';
import type Sharp from 'sharp';
import { BGG_IMG_RE } from './bgg.js';
import { cutCover, type BoxArtPlace } from './coverArt.js';

/** Where a game's full-size picture is found: its BoardGameGeek image id, or its entry's main image. */
export type ArtSource = { picture: number } | { item: number };

/** What a move needs to put a game's box art in the store. */
export interface ArtDeps {
  /** A signal that aborts when the art step's time is up (ART_BUDGET_MS): one deadline for every call below. */
  deadline(): AbortSignal;
  /** The full-size picture's address, as locateArt finds it. */
  locate(source: ArtSource, deadline: AbortSignal): Promise<URL>;
  /** The picture at that address, as downloadArt fetches it. */
  download(url: URL, deadline: AbortSignal): Promise<Uint8Array>;
  /** That picture as the site's box art (toBoxArt), framed as the owner placed it when `place` is given. */
  convert(bytes: Uint8Array, place?: BoxArtPlace): Promise<Uint8Array>;
  /** Writes the art at `path` in the store; a failure of the moment (storeFailure) is an ArtFailure. */
  put(path: string, bytes: Uint8Array, deadline: AbortSignal): Promise<void>;
}

/**
 * A step of fetching or saving the art that failed outside the app:
 * `message` says which, for the owner. `lasting` when trying again can't
 * help (BoardGameGeek has no such picture, or what it sends isn't one);
 * otherwise it failed for the moment (no answer, in time or at all, or a
 * 5xx or 429).
 */
export class ArtFailure extends Error {
  readonly lasting: boolean;
  constructor(message: string, { lasting = false, cause }: { lasting?: boolean; cause?: unknown } = {}) {
    super(message, { cause });
    this.lasting = lasting;
  }
}

/**
 * The art step's whole time, from the first lookup to the store's write: the
 * lookups, the download, sharp's first load and cut, and the write, with the
 * move's few database calls, inside the 15 s guarded() gives a move. A step
 * that runs past it is refused before the move's UPDATE, so a late answer
 * never moves the game after the owner has been told it didn't.
 */
export const ART_BUDGET_MS = 11_000;
/** How long BoardGameGeek has to say where the picture is (one or two small answers), at most. */
const LOCATE_MS = 3000;
/** How long it has to send the picture, whole, at most. */
const DOWNLOAD_MS = 6000;
/** The largest picture taken: BoardGameGeek's 1024 px `large` is well under it. */
const DOWNLOAD_MAX_BYTES = 8 * 1024 * 1024;
/** The largest answer from its images API: a few kB of JSON. */
const LOOKUP_MAX_BYTES = 256 * 1024;

const ITEM_URL = (bggId: number) =>
  `https://api.geekdo.com/api/geekitems?objectid=${bggId}&objecttype=thing&nosession=1`;
const IMAGE_URL = (pictureId: number) => `https://api.geekdo.com/api/images/${pictureId}`;

/** The `pic<id>` a link to BoardGameGeek's image host names, as its last path segment. */
const PICTURE_RE = /\/pic(\d{1,12})\.[A-Za-z]{3,4}$/;

const isId = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

/** The `pic<id>` a link to BoardGameGeek's image host names, or null for any other link. */
export function pictureId(link: string): number | null {
  if (!BGG_IMG_RE.test(link) || !URL.canParse(link)) return null;
  const id = Number(PICTURE_RE.exec(new URL(link).pathname)?.[1]);
  return isId(id) ? id : null;
}

/**
 * Where to look for a game's full-size picture, in order: the image id its
 * `image` link names, when that is a link to BoardGameGeek's image host,
 * then its BoardGameGeek entry's main image (where the picture its link
 * names has gone). None for a game with neither (a path the app used to
 * serve, another host, no entry): there is nothing to fetch.
 */
export function artSources(game: { image: string | null; bggId: number | null }): ArtSource[] {
  const { image, bggId } = game;
  const picture = image === null ? null : pictureId(image);
  return [...(picture === null ? [] : [{ picture }]), ...(isId(bggId) ? [{ item: bggId }] : [])];
}

/** A download address BoardGameGeek answered with, if it is one: https on its image host (BGG_IMG_RE). */
export function pictureUrl(raw: unknown): URL | null {
  return typeof raw === 'string' && BGG_IMG_RE.test(raw) && URL.canParse(raw) ? new URL(raw) : null;
}

/** Reads a body to its end, refusing it once it passes `max` bytes. */
async function readCapped(body: ReadableStream<Uint8Array>, max: number, tooLarge: string): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.length;
    if (size > max) throw new ArtFailure(tooLarge, { lasting: true });
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

/** Answers that say BoardGameGeek has no such thing, for good. */
const GONE = new Set([404, 410]);

/**
 * A request with the rules every one here keeps: no redirect, the deadline
 * and its own time limit, whichever ends first, and the size cap.
 */
async function capped(
  url: URL | string,
  request: typeof fetch,
  {
    deadline,
    timeoutMs,
    maxBytes,
    tooLarge,
  }: { deadline: AbortSignal; timeoutMs: number; maxBytes: number; tooLarge: string },
): Promise<Uint8Array> {
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(timeoutMs)]);
  const fail = (err: unknown): never => {
    if (err instanceof ArtFailure) throw err;
    throw new ArtFailure("BoardGameGeek's image server didn't answer", { cause: err });
  };
  const res = await request(url, { redirect: 'error', signal }).catch(fail);
  if (!res.ok || res.body === null) {
    await res.body?.cancel();
    throw GONE.has(res.status)
      ? new ArtFailure(`BoardGameGeek has no such picture (${res.status})`, { lasting: true })
      : new ArtFailure(`BoardGameGeek's image server answered ${res.status}`);
  }
  if (Number(res.headers.get('content-length')) > maxBytes) {
    await res.body.cancel();
    throw new ArtFailure(tooLarge, { lasting: true });
  }
  return readCapped(res.body, maxBytes, tooLarge).catch(fail);
}

/**
 * An answer's JSON. A page served in its place (a challenge, a rate limit)
 * is a failure of the moment: the data may be there next time.
 */
function json(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch (err) {
    throw new ArtFailure('BoardGameGeek sent a page in place of its data', { cause: err });
  }
}

/** A property of a JSON answer, or undefined where the answer has no such object. */
const field = (from: unknown, key: string): unknown =>
  typeof from === 'object' && from !== null ? (from as Record<string, unknown>)[key] : undefined;

/**
 * The full-size picture's address: the entry's main image id first, for an
 * `item`, then that image's `large` download (else its `original`), checked
 * by pictureUrl. Throws a lasting ArtFailure when BoardGameGeek has none,
 * and one of the moment when it doesn't answer.
 */
export async function locateArt(source: ArtSource, request: typeof fetch, deadline: AbortSignal): Promise<URL> {
  const options = {
    deadline,
    timeoutMs: LOCATE_MS,
    maxBytes: LOOKUP_MAX_BYTES,
    tooLarge: "BoardGameGeek's answer is too large",
  };
  let picture: number;
  if ('picture' in source) picture = source.picture;
  else {
    const id = Number(field(field(json(await capped(ITEM_URL(source.item), request, options)), 'item'), 'imageid'));
    if (!isId(id)) throw new ArtFailure(`BoardGameGeek has no picture for entry ${source.item}`, { lasting: true });
    picture = id;
  }
  const sizes = field(json(await capped(IMAGE_URL(picture), request, options)), 'images');
  const url = pictureUrl(field(field(sizes, 'large'), 'url')) ?? pictureUrl(field(field(sizes, 'original'), 'url'));
  if (url === null) throw new ArtFailure(`BoardGameGeek has no download for picture ${picture}`, { lasting: true });
  return url;
}

/**
 * Downloads the picture at `url` (from locateArt), within the deadline and
 * `maxBytes`, following no redirect. Throws an ArtFailure for an answer
 * that isn't the picture, one too large, or none in time.
 */
export function downloadArt(
  url: URL,
  request: typeof fetch,
  deadline: AbortSignal,
  { maxBytes = DOWNLOAD_MAX_BYTES } = {},
): Promise<Uint8Array> {
  return capped(url, request, {
    deadline,
    timeoutMs: DOWNLOAD_MS,
    maxBytes,
    tooLarge: `BoardGameGeek's picture is over ${maxBytes / (1024 * 1024)} MB`,
  });
}

/** The store's error classes storeFailure reads, from `@vercel/blob` as loaded. */
export type BlobErrors = Pick<
  typeof Blob,
  'BlobServiceNotAvailable' | 'BlobServiceRateLimited' | 'BlobRequestAbortedError'
>;

/** What undici says when a connection fails, or ends partway through an answer. */
const NETWORK = new Set(['fetch failed', 'terminated']);

/**
 * A failed write to the store as the owner should see it: an ArtFailure
 * (a 502, try again) for a failure of the moment, the store down or busy,
 * or not answering in time or at all; anything else as it is, for the
 * operation to report: a refused token, a store that's gone, a bug of ours,
 * and BlobUnknownError, which the client makes of both a 5xx and the
 * store's `not_allowed`, a refusal trying again won't change.
 */
export function storeFailure(err: unknown, blob: BlobErrors): unknown {
  const moment =
    err instanceof blob.BlobServiceNotAvailable ||
    err instanceof blob.BlobServiceRateLimited ||
    err instanceof blob.BlobRequestAbortedError ||
    (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')) ||
    (err instanceof TypeError && NETWORK.has(err.message));
  return moment ? new ArtFailure("the file store didn't take it", { cause: err }) : err;
}

/**
 * A downloaded picture as the site's box art (cutCover, with no pinned
 * crop, or as the owner framed it when `place` is given). Throws a lasting ArtFailure for bytes that aren't a picture sharp
 * reads.
 */
export async function toBoxArt(bytes: Uint8Array, sharp: typeof Sharp, place?: BoxArtPlace): Promise<Uint8Array> {
  const cut = await cutCover(bytes, place ? { place } : {}, sharp).catch((err: unknown) => {
    throw new ArtFailure("BoardGameGeek's answer isn't a picture", { lasting: true, cause: err });
  });
  return cut.webp;
}
