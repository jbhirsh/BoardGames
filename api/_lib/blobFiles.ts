// Where the site's files live in Vercel Blob, and the names they take there
// (#384): each rulebook's PDF at `rules/<key>.pdf`, kept at that path for
// good, or at `site/rules/<key>.pdf` for one the site found itself (#391,
// `rulebooks.in_site`), kept apart because preview and production share the
// store while such a rulebook's game is in production's database alone. The
// path follows from the key alone, so no row can name another's file.
// Each game's box art is at `art/<game id>-<hash>.webp`, the hash of
// its contents in its name so a new picture is a new address and an old one
// is never overwritten. The page links straight to the store's public
// address, so the API says what that address is, writes one kind of
// file, a moved game's box art (api/_lib/boxArt.ts), at the path its
// contents name, and deletes a removed game's files: its pictures and its
// rulebooks' PDFs (api/_resolvers/removal.ts's removeGame).
//
// The store's public address is derived from the read-write token Vercel
// sets (BLOB_READ_WRITE_TOKEN, `vercel_blob_rw_<storeId>_<secret>`): the
// store id, lowercased, is the host's first label. Only the id is read; the
// token itself never leaves this function's caller, and is never put in an
// answer or in code the browser runs.
//
// Imports nothing of the app's own: the indexing and upload scripts load it
// with Node, which doesn't resolve the API's `./x.js` imports to their `.ts`
// files.

import { createHash } from 'node:crypto';

/** What a removal needs of the store (api/_resolvers/removal.ts), each call a phase where api/_api.ts builds it. */
export interface FileStoreDeps {
  /** The path of every file whose path starts with `prefix`. */
  list(prefix: string): Promise<string[]>;
  /** Deletes the files at `paths`; one already gone is no error. */
  del(paths: string[]): Promise<void>;
}

/** The public address of a store, no trailing slash: `https://<id>.public.blob.vercel-storage.com`. */
export type BlobBase = string;

const TOKEN = /^vercel_blob_rw_([A-Za-z0-9]+)_[A-Za-z0-9]+$/;

/**
 * The public address of the store a read-write token belongs to, or null for
 * no token or one that isn't shaped as Vercel's are (the answer then names
 * no files, which the page shows as "no rulebook" and "no art", rather than
 * the API failing).
 */
export function blobBaseUrl(token: string | undefined): BlobBase | null {
  const id = token === undefined ? undefined : TOKEN.exec(token)?.[1];
  return id === undefined ? null : `https://${id.toLowerCase()}.public.blob.vercel-storage.com`;
}

/** The address of a file at `path` in the store, each segment encoded as a URL path takes it. */
export const blobUrl = (base: BlobBase, path: string): string =>
  `${base}/${path.split('/').map(encodeURIComponent).join('/')}`;

/** How many hex digits of a file's SHA-256 name it and mark it: enough to tell versions apart, short enough to read. */
const HASH_LENGTH = 12;

/** A hash as `contentHash` writes one. */
export const HASH_RE = /^[0-9a-f]{12}$/;

/** The hash of a file's bytes that names its art and marks a saved copy: the first 12 hex digits of its SHA-256. */
export function contentHash(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, HASH_LENGTH);
}

/** An imported rulebook's path in the store. */
export const rulebookPath = (key: string): string => `rules/${key}.pdf`;

/** Where a rulebook's PDF is in the store: under site/rules/ for one the site found itself, else `rulebookPath`. */
export const storedRulebookPath = (row: { key: string; inSite: boolean }): string =>
  row.inSite ? `site/${rulebookPath(row.key)}` : rulebookPath(row.key);

/** A game's box art's path in the store, for the picture whose contents hash to `hash`. */
export const artPath = (gameId: string, hash: string): string => `art/${gameId}-${hash}.webp`;

/** The id a game inside another's box art is named by in place of a game's: `<game>--<slug>`. */
export const subArtId = (gameId: string, slug: string): string => `${gameId}--${slug}`;

/**
 * What every picture of a game's path starts with, `art/<game id>-`: a
 * game's wishlist art, its box art and any it replaced alike. A longer id
 * that starts the same (`seti-2` after `seti`) starts so too, so a listing
 * by it is sorted with parseArtPath.
 */
export const artPrefix = (gameId: string): string => `art/${gameId}-`;

/** A picture's path names its contents, so it never changes: browsers and the edge keep it a year. */
export const ART_MAX_AGE = 31_536_000;

/** What a path under `art/` holds: the game's id and the hash, or null for any other path. */
export const ART_PATH_RE = /^art\/([a-z0-9][a-z0-9-]{0,63})-([0-9a-f]{12})\.webp$/;

/** A rulebook's key as its path names it, under rules/ or site/rules/, or null for any other path. */
const RULEBOOK_PATH_RE = /^(?:site\/)?rules\/([A-Za-z0-9][A-Za-z0-9.-]*)\.pdf$/;

/** The game id and hash an art path names, or null. */
export function parseArtPath(path: string): { gameId: string; hash: string } | null {
  const match = ART_PATH_RE.exec(path);
  return match ? { gameId: match[1], hash: match[2] } : null;
}

/** The rulebook key a rulebook path names (`rules/<key>.pdf` or `site/rules/<key>.pdf`), or null. */
export const parseRulebookPath = (path: string): string | null => RULEBOOK_PATH_RE.exec(path)?.[1] ?? null;
