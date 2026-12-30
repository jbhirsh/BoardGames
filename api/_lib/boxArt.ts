// A game's box art, fetched when moved off the wishlist (#384), else index-files.ts refuses
// every later run. Cut as fetch-box-art.ts does, stored under its hash, recorded by the move's
// UPDATE.
//
// The `image` thumbnail would blur, and its signed address can't give
// the original. So it takes a picked cover or the entry's main image.
// api.geekdo.com's images API is unused: unofficial, and it answered
// 404 (2026-12-10).

import type * as Blob from '@vercel/blob';
import type Sharp from 'sharp';
import { BGG_IMG_RE } from './bgg.js';
import { decodeEntities } from './bggSite.js';
import { cutCover, type BoxArtPlace } from './coverArt.js';

/** Where a game's full-size picture is found: an address BoardGameGeek listed for a cover, or its entry's main image. */
export type ArtSource = { image: string } | { item: number };

/** What a move needs for box art. Outside calls are injected (wrapped by api/_api.ts), so this imports no Sentry. */
export interface ArtDeps {
  /** A signal that aborts when the art step's time is up (ART_BUDGET_MS): one deadline for every call below. */
  deadline: () => AbortSignal;
  /** The full-size picture's address, as locateArt finds it (the BGG_API_TOKEN, when set, goes with its one request). */
  locate: (source: ArtSource, deadline: AbortSignal) => Promise<URL>;
  /** The picture at that address, as downloadArt fetches it. */
  download: (url: URL, deadline: AbortSignal) => Promise<Uint8Array>;
  /** That picture as the site's box art (toBoxArt), framed as the owner placed it when `place` is given. */
  convert: (bytes: Uint8Array, place?: BoxArtPlace) => Promise<Uint8Array>;
  /** Writes the art at `path` in the store; a failure of the moment (storeFailure) is an ArtFailure. */
  put: (path: string, bytes: Uint8Array, deadline: AbortSignal) => Promise<void>;
}

/**
 * A step that failed outside the app, said in `message` for the owner. `lasting` when retrying
 * can't help, else momentary (no answer, 5xx, 429).
 */
export class ArtFailure extends Error {
  readonly lasting: boolean;
  constructor(message: string, { lasting = false, cause }: { lasting?: boolean; cause?: unknown } = {}) {
    super(message, { cause });
    this.lasting = lasting;
  }
}

/**
 * The art step's whole time, inside guarded()'s 15 s for a move. Past it, refused before the
 * UPDATE, so a late answer never moves a game already reported unmoved.
 */
export const ART_BUDGET_MS = 11_000;
/** How long BoardGameGeek has to say where the picture is (one or two small answers), at most. */
const LOCATE_MS = 3000;
/** How long it has to send the picture, whole, at most. */
const DOWNLOAD_MS = 6000;
/** The largest picture taken: BoardGameGeek's 1024 px `large` is well under it. */
const DOWNLOAD_MAX_BYTES = 8 * 1024 * 1024;
/** The largest answer from the entry's XML: a few kB (names and links). */
const LOOKUP_MAX_BYTES = 256 * 1024;

const ITEM_URL = (bggId: number) => `https://boardgamegeek.com/xmlapi2/thing?id=${bggId}`;
/** The entry's main image, the first `<image>` of its XML answer. */
const MAIN_IMAGE_RE = /<image>([^<]*)<\/image>/;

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
 * Where to look for a game's full-size picture: its BoardGameGeek entry's
 * main image. None for a game with no entry: there is nothing to fetch.
 */
export function artSources(game: { bggId: number | null }): ArtSource[] {
  return isId(game.bggId) ? [{ item: game.bggId }] : [];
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

/** A request under the rules every one here keeps: no redirect, deadline and own time limit, size cap. Addresses are BGG's https image host or API. */
async function attempt(
  url: URL | string,
  request: typeof fetch,
  {
    deadline,
    timeoutMs,
    maxBytes,
    tooLarge,
    headers,
  }: { deadline: AbortSignal; timeoutMs: number; maxBytes: number; tooLarge: string; headers?: HeadersInit },
): Promise<Uint8Array> {
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(timeoutMs)]);
  const fail = (err: unknown): never => {
    if (err instanceof ArtFailure) throw err;
    throw new ArtFailure("BoardGameGeek's image server didn't answer", { cause: err });
  };
  const res = await request(url, { redirect: 'error', signal, ...(headers ? { headers } : {}) }).catch(fail);
  // 202 is BoardGameGeek's "queued, ask again": no data yet, and not a picture's absence.
  if (res.status === 202) {
    await res.body?.cancel();
    throw new ArtFailure('BoardGameGeek had not prepared its answer yet');
  }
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

/** attempt, retried once at once after a momentary failure, unless past the deadline; lasting failures are final. */
async function capped(...args: Parameters<typeof attempt>): Promise<Uint8Array> {
  try {
    return await attempt(...args);
  } catch (err) {
    if (!(err instanceof ArtFailure) || err.lasting || args[2].deadline.aborted) throw err;
    return attempt(...args);
  }
}

/**
 * The full-size picture's address: the cover's (checked by pictureUrl) or the entry's main
 * image. Throws a lasting ArtFailure when BGG has none.
 */
export async function locateArt(
  source: ArtSource,
  request: typeof fetch,
  deadline: AbortSignal,
  token?: string,
): Promise<URL> {
  if ('image' in source) {
    const url = pictureUrl(source.image);
    if (url === null) throw new ArtFailure('BoardGameGeek has no download for that cover', { lasting: true });
    return url;
  }
  if (!token) throw new ArtFailure("BoardGameGeek's key isn't set, so its picture can't be looked up");
  const xml = new TextDecoder().decode(
    await capped(ITEM_URL(source.item), request, {
      deadline,
      timeoutMs: LOCATE_MS,
      maxBytes: LOOKUP_MAX_BYTES,
      tooLarge: "BoardGameGeek's answer is too large",
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  const url = pictureUrl(decodeEntities(MAIN_IMAGE_RE.exec(xml)?.[1]?.trim() ?? ''));
  if (url === null) throw new ArtFailure(`BoardGameGeek has no picture for entry ${source.item}`, { lasting: true });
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
 * A failed store write as the owner should see it: an ArtFailure if momentary. Else unchanged
 * (refused token, bugs, BlobUnknownError, which also covers `not_allowed` refusals).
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
 * A picture as box art (cutCover, unpinned, or framed by `place`). Throws a lasting ArtFailure
 * if sharp can't read it.
 */
export async function toBoxArt(bytes: Uint8Array, sharp: typeof Sharp, place?: BoxArtPlace): Promise<Uint8Array> {
  const cut = await cutCover(bytes, place ? { place } : {}, sharp).catch((err: unknown) => {
    throw new ArtFailure("BoardGameGeek's answer isn't a picture", { lasting: true, cause: err });
  });
  return cut.webp;
}
