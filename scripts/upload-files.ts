// Uploads rulebooks to `rules/<key>.pdf` and art to `art/<game id>-<hash>.webp` in Blob (#384). Checks everything
// first; run `npm run index-files` after. WARNING: the store is shared by all environments, so `--replace` changes the
// live site at once.
//
//   BLOB_READ_WRITE_TOKEN=... node scripts/upload-files.ts --rules <folder> --art <folder> [--replace] [--db preview|production]
//
// Safe to rerun; that finishes a half-done upload.

import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ART_MAX_AGE,
  artPath,
  contentHash,
  parseArtPath,
  parseRulebookPath,
  rulebookPath,
  storedRulebookPath,
} from '../api/_lib/blobFiles.ts';
import { open } from '../api/_db/connection.ts';
import { rulebooks } from '../api/_db/schema.ts';
import { vercelStore, type BlobFile, type BlobStore } from './blob-store.ts';
import { databaseFor } from './db.ts';
import { must } from '../shared/must.ts';

/** What a run may leave in the store: the free plan's 1 GB, less some room. */
export const STORE_LIMIT_BYTES = 900_000_000;

/** Browser and edge cache for a rulebook: short, as it can be replaced. */
const RULEBOOK_MAX_AGE = 300;

/** Said whenever a run overwrites a rulebook: what it does to the live site, and what to do next. */
export const REPLACE_WARNING =
  'WARNING: --replace overwrites a rulebook the live site serves at once (the store is shared by every environment and the path is stable). Its size and hash in the games answer are stale until you run `index files` for production (and preview) straight away.';

// Different bytes at a rulebook's path are refused without --replace; saved copies follow the next indexed
// hash. The art folder may hold `wishlist/`; collection pictures win. site/rules/ is only the site's (#391).
export interface UploadOptions {
  /** A folder of `<key>.pdf` files. */
  rulesDir?: string;
  /** A folder of `<game id>.webp` files, and a `wishlist/` one of the same. */
  artDir?: string;
  /** Overwrite a rulebook whose bytes differ from the store's. */
  replace?: boolean;
  /** The size and hash a database records for each rulebook, by path: what stands in for downloading the store's copy. */
  recorded?: ReadonlyMap<string, { size: number; hash: string }>;
  /** The environment `recorded` came from, named in the log. */
  db?: string;
  log?: (line: string) => void;
}

interface Planned {
  path: string;
  bytes: Uint8Array;
  contentType: string;
  maxAge: number;
  /** Overwriting a file the store has, which only `replace` allows. */
  replace: boolean;
}

/** The files named `*<ext>` in a folder, or none when the folder isn't there. */
async function filesIn(dir: string | undefined, ext: string): Promise<string[]> {
  if (dir === undefined) return [];
  try {
    return (await readdir(dir)).filter((f) => f.endsWith(ext)).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/** The bytes in a file, as the Uint8Array the store takes. */
const bytesOf = async (path: string): Promise<Uint8Array> => new Uint8Array(await readFile(path));

/**
 * Whether the store's file matches these bytes: sizes first, then the
 * database's hash, downloading only without one.
 */
async function sameAsStored(
  store: BlobStore,
  there: BlobFile,
  bytes: Uint8Array,
  recorded: { size: number; hash: string } | undefined,
): Promise<boolean> {
  if (there.size !== bytes.length) return false;
  if (recorded && recorded.size === there.size) return recorded.hash === contentHash(bytes);
  return contentHash(await store.read(there)) === contentHash(bytes);
}

/** What the run has found so far: files to write and reasons to write none. */
interface Uploading {
  store: BlobStore;
  options: UploadOptions;
  stored: ReadonlyMap<string, BlobFile>;
  planned: Planned[];
  refused: string[];
  log: (line: string) => void;
}

async function planRulebook({ store, options, stored, planned, refused, log }: Uploading, file: string) {
  const path = rulebookPath(file.slice(0, -'.pdf'.length));
  if (parseRulebookPath(path) === null)
    throw new Error(`${file} isn't named for a rulebook: <key>.pdf, letters, digits, dots and dashes`);
  const bytes = await bytesOf(join(must(options.rulesDir), file));
  const there = stored.get(path);
  if (there && (await sameAsStored(store, there, bytes, options.recorded?.get(path)))) {
    log(`${path}: already there`);
  } else if (there && !options.replace) {
    refused.push(`${path}: the store holds a different file; pass --replace to change it on purpose`);
  } else {
    planned.push({
      path,
      bytes,
      contentType: 'application/pdf',
      maxAge: RULEBOOK_MAX_AGE,
      replace: there !== undefined,
    });
  }
}

/** One picture, the first of each game's taken. `art` holds the ids taken and their paths. */
async function planPicture({ stored, planned, log }: Uploading, art: Map<string, string>, dir: string, file: string) {
  const id = file.slice(0, -'.webp'.length);
  const bytes = await bytesOf(join(dir, file));
  const path = artPath(id, contentHash(bytes));
  if (parseArtPath(path) === null)
    throw new Error(`${file} isn't named for a game: <id>.webp, lowercase letters, digits and dashes`);
  const kept = art.get(id);
  if (kept !== undefined) {
    log(
      `${file}: ${kept === path ? 'the same picture as' : 'a different picture from'} the one already taken for ${id}; ${kept === path ? 'once' : 'kept the first'}`,
    );
    return;
  }
  art.set(id, path);
  if (stored.has(path)) log(`${path}: already there`);
  else planned.push({ path, bytes, contentType: 'image/webp', maxAge: ART_MAX_AGE, replace: false });
}

/** Why the files to add don't fit in the store, or null. */
function noRoom({ stored, planned }: Uploading, held: number): string | null {
  const added = planned.reduce((sum, p) => sum + p.bytes.length - (stored.get(p.path)?.size ?? 0), 0);
  if (added <= 0 || held + added <= STORE_LIMIT_BYTES) return null;
  return `the store holds ${Math.round(held / 1e6)} MB and this adds ${Math.round(added / 1e6)} MB, past ${Math.round(STORE_LIMIT_BYTES / 1e6)} MB (the free plan holds 1 GB): shrink the PDFs or delete files first`;
}

/** Uploads what the folders hold that the store lacks; returns the paths it wrote. */
export async function uploadFiles(store: BlobStore, options: UploadOptions): Promise<string[]> {
  const log = options.log ?? (() => {});
  const [rulesHave, artHave] = await Promise.all([store.list('rules/'), store.list('art/')]);
  const stored = new Map([...rulesHave, ...artHave].map((f) => [f.path, f]));
  const uploading: Uploading = { store, options, stored, planned: [], refused: [], log };
  const { planned, refused } = uploading;

  for (const file of await filesIn(options.rulesDir, '.pdf')) await planRulebook(uploading, file);
  const art = new Map<string, string>();
  for (const dir of [options.artDir, options.artDir && join(options.artDir, 'wishlist')]) {
    for (const file of await filesIn(dir, '.webp')) await planPicture(uploading, art, must(dir), file);
  }

  const siteHave = await store.list('site/rules/');
  const full = noRoom(
    uploading,
    [...rulesHave, ...artHave, ...siteHave].reduce((sum, f) => sum + f.size, 0),
  );
  if (full) refused.push(full);
  if (planned.some((p) => p.replace)) log(REPLACE_WARNING);
  if (refused.length > 0) throw new Error(`nothing was uploaded:\n${refused.map((r) => `  ${r}`).join('\n')}`);
  for (const { path, bytes, contentType, maxAge, replace } of planned) {
    await store.write(path, bytes, { contentType, maxAge, replace });
    log(`${path}: ${replace ? 'replaced' : 'uploaded'} (${bytes.length} bytes)`);
  }
  return planned.map((p) => p.path);
}

/** The value of a flag that names a database. */
function databaseName(name: string | undefined): 'preview' | 'production' {
  if (name !== 'preview' && name !== 'production') throw new Error('--db needs preview or production');
  return name;
}

/** The value of a flag that names a folder. */
function folderFor(flag: string, dir: string | undefined): string {
  if (dir === undefined || dir.startsWith('--')) throw new Error(`${flag} needs a folder`);
  return resolve(dir);
}

/** The command's folders and flag, from its arguments. */
export function parseArgs(argv: string[]): UploadOptions {
  const options: UploadOptions = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = must(argv[i]);
    if (arg === '--replace') options.replace = true;
    else if (arg === '--db') options.db = databaseName(argv[++i]);
    else if (arg === '--rules') options.rulesDir = folderFor(arg, argv[++i]);
    else if (arg === '--art') options.artDir = folderFor(arg, argv[++i]);
    else
      throw new Error(
        `unknown argument "${arg}" (supported: --rules <folder>, --art <folder>, --replace, --db preview|production)`,
      );
  }
  if (options.rulesDir === undefined && options.artDir === undefined)
    throw new Error('name a folder: --rules <folder> and/or --art <folder>');
  return options;
}

/** What a database records of each rulebook it has a hash for, by the path the store holds it at. */
export async function recordedRulebooks(env: NodeJS.ProcessEnv, name: string) {
  const { conn } = databaseFor(env, name);
  const { db, client } = open(conn);
  try {
    const rows = await db.select().from(rulebooks);
    return new Map(
      rows.flatMap((r) =>
        r.size != null && r.hash != null ? [[storedRulebookPath(r), { size: r.size, hash: r.hash }] as const] : [],
      ),
    );
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = parseArgs(process.argv.slice(2));
  const written = await uploadFiles(vercelStore(process.env.BLOB_READ_WRITE_TOKEN), {
    ...options,
    recorded: options.db ? await recordedRulebooks(process.env, options.db) : undefined,
    log: console.log,
  });
  console.log(`${written.length} file(s) written.`);
}
