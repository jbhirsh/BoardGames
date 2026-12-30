// Where files live in Vercel Blob (#384): rulebooks at `rules/<key>.pdf`. Site-found ones
// (#391, `in_site`) go to `site/rules/`, as previews share the store. Art is at
// `art/<id>-<hash>.webp`, never overwritten.
//
// Paths follow from the key alone, so no row can name another's file.
//
// Imports nothing of the app's own: plain Node scripts load it.

import { createHash } from 'node:crypto';
import { must } from '../../shared/must.ts';

/** What a removal needs of the store (api/_resolvers/removal.ts), each call a phase where api/_api.ts builds it. */
export interface FileStoreDeps {
  /** The path of every file whose path starts with `prefix`. */
  list: (prefix: string) => Promise<string[]>;
  /** Deletes the files at `paths`; one already gone is no error. */
  del: (paths: string[]) => Promise<void>;
}

/** The public address of a store, no trailing slash: `https://<id>.public.blob.vercel-storage.com`. */
export type BlobBase = string;

const TOKEN = /^vercel_blob_rw_([A-Za-z0-9]+)_[A-Za-z0-9]+$/;

/**
 * The store's public address, from the id in BLOB_READ_WRITE_TOKEN. Null for a bad token, so
 * the page shows no files. The token never goes in an answer or the browser.
 */
export function blobBaseUrl(token: string | undefined): BlobBase | null {
  const id = token === undefined ? undefined : TOKEN.exec(token)?.[1];
  return id === undefined ? null : `https://${id.toLowerCase()}.public.blob.vercel-storage.com`;
}

/** The address of a file at `path` in the store, each segment encoded as a URL path takes it. */
export const blobUrl = (base: BlobBase, path: string): string =>
  `${base}/${path.split('/').map(encodeURIComponent).join('/')}`;

/** Hex digits of a file's SHA-256 that name it: enough to tell versions apart, short to read. */
const HASH_LENGTH = 12;

/** A hash as `contentHash` writes one. */
export const HASH_RE = /^[0-9a-f]{12}$/;

/** A file's hash for its art name and saved copies: the first 12 hex of SHA-256. */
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
 * The prefix of a game's picture paths. Longer ids share it (`seti-2` under `seti`), so
 * listings are sorted with parseArtPath.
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
  return match ? { gameId: must(match[1]), hash: must(match[2]) } : null;
}

/** The rulebook key a rulebook path names (`rules/<key>.pdf` or `site/rules/<key>.pdf`), or null. */
export const parseRulebookPath = (path: string): string | null => RULEBOOK_PATH_RE.exec(path)?.[1] ?? null;
