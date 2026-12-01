// Puts rulebook PDFs and box art into the site's Vercel Blob store (#384):
// each PDF at `rules/<key>.pdf`, each picture at `art/<game id>-<hash>.webp`
// (api/_lib/blobFiles.ts), reading them from folders. It writes nothing
// until every file has been checked, and it never overwrites a file with
// different bytes by accident:
//
//   - a rulebook already at its path with the same bytes is left alone; with
//     different bytes the whole run is refused, naming each, unless
//     `--replace` says the change is meant (a PDF given a text layer, a
//     corrected edition). Saved copies on visitors' devices follow the new
//     hash the next indexing run writes;
//   - a picture's path holds its contents' hash, so a different picture is a
//     different path and nothing is ever overwritten; one already there is
//     left alone.
//
// WARNING about --replace: the store is shared by production, previews and
// every environment, and a rulebook's path is stable, so a replaced PDF is
// what the live site serves at once, with the old size and hash in its games
// answer until `index files` runs for production (and preview) again. Run it
// straight after, and only for a file you mean to change. A new picture is
// never this: its path is new.
//
//   BLOB_READ_WRITE_TOKEN=... node scripts/upload-files.ts --rules <folder> --art <folder> [--replace]
//
// The art folder holds `<game id>.webp` files, and may hold a `wishlist/`
// folder of the same (where the repository kept the wishlist's, so a game
// in both takes its collection picture). Either folder may be left out.
// Run `npm run index-files` after, which records what is there.
//
// It puts each PDF at rules/<key>.pdf, the imported rulebooks' place. A
// rulebook the site found itself goes up at site/rules/<key>.pdf with its
// row (`rulebooks.in_site`), by the site's own run (#391), never by this
// script: one put here for such a row is refused by the next indexing run
// as no rulebook's.
//
// Safe to run again: it is how a half-done upload is finished.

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
} from '../api/_lib/blobFiles.ts';
import { vercelStore, type BlobStore } from './blob-store.ts';

/** How long a rulebook may be kept by browsers and the edge: short, as it can be replaced at its path. */
const RULEBOOK_MAX_AGE = 300;

/** Said whenever a run overwrites a rulebook: what it does to the live site, and what to do next. */
export const REPLACE_WARNING =
  'WARNING: --replace overwrites a rulebook the live site serves at once (the store is shared by every environment and the path is stable). Its size and hash in the games answer are stale until you run `index files` for production (and preview) straight away.';

export interface UploadOptions {
  /** A folder of `<key>.pdf` files. */
  rulesDir?: string;
  /** A folder of `<game id>.webp` files, and a `wishlist/` one of the same. */
  artDir?: string;
  /** Overwrite a rulebook whose bytes differ from the store's. */
  replace?: boolean;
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

/** Uploads what the folders hold that the store lacks; returns the paths it wrote. */
export async function uploadFiles(store: BlobStore, options: UploadOptions): Promise<string[]> {
  const log = options.log ?? (() => {});
  const [rulesHave, artHave] = await Promise.all([store.list('rules/'), store.list('art/')]);
  const stored = new Map([...rulesHave, ...artHave].map((f) => [f.path, f]));
  const planned: Planned[] = [];
  const refused: string[] = [];

  for (const file of await filesIn(options.rulesDir, '.pdf')) {
    const path = rulebookPath(file.slice(0, -'.pdf'.length));
    if (parseRulebookPath(path) === null)
      throw new Error(`${file} isn't named for a rulebook: <key>.pdf, letters, digits, dots and dashes`);
    const bytes = await bytesOf(join(options.rulesDir!, file));
    const there = stored.get(path);
    if (there && contentHash(await store.read(there)) === contentHash(bytes)) {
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

  const art = new Map<string, string>();
  for (const dir of [options.artDir, options.artDir && join(options.artDir, 'wishlist')]) {
    for (const file of await filesIn(dir, '.webp')) {
      const id = file.slice(0, -'.webp'.length);
      const bytes = await bytesOf(join(dir!, file));
      const path = artPath(id, contentHash(bytes));
      if (parseArtPath(path) === null)
        throw new Error(`${file} isn't named for a game: <id>.webp, lowercase letters, digits and dashes`);
      const kept = art.get(id);
      if (kept !== undefined) {
        log(
          `${file}: ${kept === path ? 'the same picture as' : 'a different picture from'} the one already taken for ${id}; ${kept === path ? 'once' : 'kept the first'}`,
        );
      } else if (stored.has(path)) {
        art.set(id, path);
        log(`${path}: already there`);
      } else {
        art.set(id, path);
        planned.push({ path, bytes, contentType: 'image/webp', maxAge: ART_MAX_AGE, replace: false });
      }
    }
  }

  if (planned.some((p) => p.replace)) log(REPLACE_WARNING);
  if (refused.length > 0) throw new Error(`nothing was uploaded:\n${refused.map((r) => `  ${r}`).join('\n')}`);
  for (const { path, bytes, contentType, maxAge, replace } of planned) {
    await store.write(path, bytes, { contentType, maxAge, replace });
    log(`${path}: ${replace ? 'replaced' : 'uploaded'} (${bytes.length} bytes)`);
  }
  return planned.map((p) => p.path);
}

/** The command's folders and flag, from its arguments. */
export function parseArgs(argv: string[]): UploadOptions {
  const options: UploadOptions = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--replace') options.replace = true;
    else if (arg === '--rules' || arg === '--art') {
      const dir = argv[++i];
      if (dir === undefined || dir.startsWith('--')) throw new Error(`${arg} needs a folder`);
      if (arg === '--rules') options.rulesDir = resolve(dir);
      else options.artDir = resolve(dir);
    } else throw new Error(`unknown argument "${arg}" (supported: --rules <folder>, --art <folder>, --replace)`);
  }
  if (options.rulesDir === undefined && options.artDir === undefined)
    throw new Error('name a folder: --rules <folder> and/or --art <folder>');
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const written = await uploadFiles(vercelStore(process.env.BLOB_READ_WRITE_TOKEN), {
    ...parseArgs(process.argv.slice(2)),
    log: console.log,
  });
  console.log(`${written.length} file(s) written.`);
}
