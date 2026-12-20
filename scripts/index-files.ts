// Records what Vercel Blob holds in the database (#384): for each rulebook
// its PDF's size, hash and extracted text (`rulebooks`, `rulebook_text`), and
// for each game the path and hash of its box art (`games`). The games answer
// carries the sizes and hashes to the page and the service worker; the rules
// assistant and the eval read the text. Nothing is written until every file
// has been read and checked:
//
//   - a rulebook the database names must be in the store at its path
//     (site/rules/<key>.pdf where `rulebooks.in_site`, else rules/<key>.pdf),
//     and a PDF under rules/ no rulebook names is refused (a renamed one that
//     left its old file behind). One under site/rules/, where the site puts
//     the rulebooks it finds itself (#391), is refused only in production,
//     whose database every site run writes: preview and production share the
//     store, but a game moved on the site is in production's database alone,
//     so in preview's (or a development one) it is listed and left alone;
//   - every game on the shelf or on its way must have box art (a move on the
//     site fetches it, api/_resolvers/moves.ts, so only a game imported or
//     moved some other way can lack it; the refusal names it and the
//     commands that put its art there), and a picture under art/ no game
//     owns is refused (a game's Remove deletes its files, so one is left by
//     a delete that failed, which Sentry names; the refusal, as a stray
//     PDF's, says how to delete it); where a game has several (a replaced
//     picture), the newest is the one, and its contents must hash to the
//     hash in its name;
//   - each text must pass the quality check (scripts/rules-text-quality.mjs):
//     pages marked in order, real words, no stray OCR letters, and no two
//     rulebooks sharing most of their text. A garbled extraction fails the
//     run here, naming it, and no row is written.
//
// Then each rulebook is written in a batch of its own and each game's art in
// a statement of its own, so a run is safe to run again (it is how a changed
// file is picked up), and one stopped halfway leaves rows that are each whole.
//
//   node scripts/index-files.ts preview|production [preview|production] [--game <id>]
//
// A full run reads a file only when the database doesn't already hold what
// it would write: a rulebook whose size in the store is the size recorded
// (with its hash and text), and a picture whose path and hash are the ones
// its game records (a picture's path holds its hash, so it never changes
// under that name), are left alone, so a run with nothing new downloads
// nothing. The Blob store's free transfer is 10 GB a month and every read
// counts (the Dec 19 pause came from reading all of it on each run), so a
// run is also held to MAX_READ_BYTES of reads, and naming both environments
// reads each file once for both. `--dry-run` lists what a run would read
// (a rulebook with its size, a picture) and reads and writes nothing, so a
// run can be checked before it costs any transfer. `--game` always reads its game's rulebooks
// (it is how a replaced file is picked up).
//
// With `--game`, only that game's rulebooks are read and written (no art,
// and no other file is checked): the site's own run, once a rulebook it
// found is approved. Their text still passes the quality check, and is
// compared with every other rulebook's text as stored in `rulebook_text`,
// without reading their PDFs again.
//
// Run by the Index files workflow (index-files.yml), which holds the Blob
// token and the databases' write tokens. The database named must record that
// same environment (api/_db/environment.ts). Without a name, it takes the
// development database (DEV_DB_PATH).
//
// Imports only what Node loads as it stands (the schema, the connection,
// the store, the quality check).

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { and, eq, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { open, recordedEnvironment, type Env } from '../api/_db/connection.ts';
import { checkEnvironment, type DbEnvironment } from '../api/_db/environment.ts';
import { games, rulebooks, rulebookText, subGames } from '../api/_db/schema.ts';
import { edgeColour } from '../api/_lib/coverArt.ts';
import { contentHash, parseArtPath, parseRulebookPath, storedRulebookPath, subArtId } from '../api/_lib/blobFiles.ts';
import { SLUG_RE } from '../api/_lib/slug.ts';
import { cachedReads, limitedReads, vercelStore, type BlobFile, type BlobStore } from './blob-store.ts';
import { databaseFor } from './db.ts';
import { rulesTextOf } from './extract-rules-text.mjs';
import { loadDictionary, qualityProblems } from './rules-text-quality.ts';

/** What a run needs from outside itself. */
export interface IndexDeps {
  db: LibSQLDatabase;
  store: BlobStore;
  /** The environment the database must record; none for a development database. */
  expected: DbEnvironment | undefined;
  dictionary: ReadonlySet<string>;
  /** A rulebook's text from its PDF's bytes, as extract-rules-text.mjs's rulesTextOf. */
  extract: (bytes: Uint8Array, key: string) => Promise<string>;
  /** A box art's edge colour from its bytes, as coverArt.ts's edgeColour. */
  edge: (bytes: Uint8Array) => Promise<string>;
  log?: (line: string) => void;
}

/** What a run may be asked beside its game: `dryRun` lists the files it would read and reads and writes nothing. */
export interface IndexOptions {
  game?: string;
  dryRun?: boolean;
}

/** What a run wrote. */
export interface Indexed {
  rulebooks: number;
  art: number;
}

/**
 * What to do about a file no row names, said after each: a game's Remove
 * deletes its files (api/_resolvers/removal.ts), so one is a delete that
 * failed (Sentry names its files), or something put there by hand.
 */
export const LEFT_OVER =
  "if no environment's database names it (preview and production share the store), delete it in Vercel's dashboard (Storage, the board-games-files store), then index again";

/** The newest file of each game's pictures, by the game's id, and the pictures no game owns. */
function artOf(files: BlobFile[], gameIds: ReadonlySet<string>) {
  const newest = new Map<string, { file: BlobFile; hash: string }>();
  const problems: string[] = [];
  for (const file of files) {
    const parsed = parseArtPath(file.path);
    if (parsed === null) problems.push(`${file.path} isn't named <game id>-<hash>.webp`);
    else if (!gameIds.has(parsed.gameId)) problems.push(`${file.path} is no game's: ${LEFT_OVER}`);
    else if ((newest.get(parsed.gameId)?.file.uploadedAt ?? -1) < file.uploadedAt) {
      newest.set(parsed.gameId, { file, hash: parsed.hash });
    }
  }
  return { newest, problems };
}

/** A rulebook the run reads: its key, its path in the store, and its file there. */
interface Book {
  key: string;
  path: string;
  file: BlobFile;
}

/** Each rulebook's key, by its path in the store. */
const pathsOf = (books: ReadonlyArray<{ key: string; inSite: boolean }>) =>
  new Map(books.map((book) => [storedRulebookPath(book), book.key]));

/** The rulebooks at the paths given, each with its file; one missing from the store is a problem. */
function booksAt(keyAt: ReadonlyMap<string, string>, files: readonly BlobFile[], problems: string[]): Book[] {
  const fileAt = new Map(files.map((f) => [f.path, f]));
  return [...keyAt].flatMap(([path, key]) => {
    const file = fileAt.get(path);
    if (file) return [{ key, path, file }];
    problems.push(`rulebook ${key}: ${path} isn't in the store`);
    return [];
  });
}

/**
 * The rulebook PDFs no row names. Under rules/, the imported rulebooks'
 * folder, each is refused. Under site/rules/, where the site puts the
 * rulebooks it finds itself, one is refused in production, as every site
 * run writes production's database; elsewhere it is production's: the
 * store is shared, but a game moved on the site is in production's
 * database alone, so it is listed and left alone.
 */
function strayPdfs(
  pdfs: readonly BlobFile[],
  sitePdfs: readonly BlobFile[],
  keyAt: ReadonlyMap<string, string>,
  production: boolean,
  problems: string[],
  log: (line: string) => void,
) {
  for (const { path } of pdfs) {
    if (parseRulebookPath(path) === null) problems.push(`${path} isn't named rules/<key>.pdf`);
    else if (!keyAt.has(path)) problems.push(`${path} is no rulebook's: ${LEFT_OVER}`);
  }
  for (const { path } of sitePdfs) {
    if (parseRulebookPath(path) === null) problems.push(`${path} isn't named site/rules/<key>.pdf`);
    else if (keyAt.has(path)) continue;
    else if (production) problems.push(`${path} is no rulebook's: ${LEFT_OVER}`);
    else log(`${path}: no rulebook here names it, so it is another environment's; left alone`);
  }
}

/**
 * Each game's newest picture under art/, checked against the hash in its
 * name. A game on the shelf or on its way with none is refused, naming the
 * commands that put its art there.
 */
async function artToWrite(
  store: BlobStore,
  shelf: ReadonlyArray<{
    id: string;
    name: string;
    status: string;
    artPath: string | null;
    artHash: string | null;
    artEdge: string | null;
  }>,
  inside: ReadonlyArray<{
    gameId: string;
    slug: string;
    artPath: string | null;
    artHash: string | null;
    artEdge: string | null;
  }>,
  pictures: BlobFile[],
  expected: DbEnvironment | undefined,
  problems: string[],
  edgeOf: IndexDeps['edge'],
  /** Given for a dry run: it says each picture it would read, and reads none. */
  wouldRead?: (line: string) => void,
) {
  const { newest, problems: orphans } = artOf(
    pictures,
    new Set([...shelf.map((g) => g.id), ...inside.map((s) => subArtId(s.gameId, s.slug))]),
  );
  problems.push(...orphans);
  const boxArt = ['npm run box-art --', expected, '<game id>'].filter(Boolean).join(' ');
  for (const g of shelf) {
    if (!newest.has(g.id) && (g.status === 'owned' || g.status === 'arriving')) {
      problems.push(
        `${g.id}: ${g.name} is ${g.status === 'owned' ? 'in the collection' : 'on Coming Soon'} but its box art isn't in the store; cut it (${boxArt.replace('<game id>', g.id)}), upload it (npm run upload-files -- --art box-art), then index again`,
      );
    }
  }
  const art: Array<{ id: string; path: string; hash: string; edge: string }> = [];
  const recorded = new Map<string, { artPath: string | null; artHash: string | null; artEdge: string | null }>([
    ...shelf.map((g) => [g.id, g] as const),
    ...inside.map((s) => [subArtId(s.gameId, s.slug), s] as const),
  ]);
  for (const [id, { file, hash }] of newest) {
    // The name holds the hash, so a picture the row already records was checked when it was written.
    const row = recorded.get(id);
    if (row?.artPath === file.path && row.artHash === hash && row.artEdge != null) continue;
    if (wouldRead) {
      wouldRead(`would read ${file.path} (${file.size} bytes)`);
      continue;
    }
    const bytes = await store.read(file);
    if (contentHash(bytes) === hash) art.push({ id, path: file.path, hash, edge: await edgeOf(bytes) });
    else problems.push(`${file.path}: its contents don't hash to the hash in its name`);
  }
  return art;
}

/**
 * Reads the store and the database's rows, checks every file, and writes
 * what it found; throws, writing nothing, listing each rule broken.
 *
 * With `game`, only that game's rulebooks are read and written, and no art:
 * their text is still held to the quality check, and compared with every
 * other rulebook's stored text (`rulebook_text`) rather than their PDFs.
 */
export async function indexFiles(deps: IndexDeps, { game, dryRun }: IndexOptions = {}): Promise<Indexed> {
  const { db, store, dictionary } = deps;
  const log = deps.log ?? (() => {});
  checkEnvironment(await recordedEnvironment(db), deps.expected);
  const problems: string[] = [];

  let books: Book[];
  let art: Array<{ id: string; path: string; hash: string; edge: string }> = [];
  let insideSubs: Array<{ gameId: string; slug: string }> = [];
  let others: Array<readonly [string, string]>;
  if (game === undefined) {
    const [rows, shelf, inside, pdfs, sitePdfs, pictures, texts] = await Promise.all([
      db
        .select({ key: rulebooks.key, inSite: rulebooks.inSite, size: rulebooks.size, hash: rulebooks.hash })
        .from(rulebooks),
      db
        .select({
          id: games.id,
          name: games.name,
          status: games.status,
          artPath: games.artPath,
          artHash: games.artHash,
          artEdge: games.artEdge,
        })
        .from(games),
      db
        .select({
          gameId: subGames.gameId,
          slug: subGames.slug,
          artPath: subGames.artPath,
          artHash: subGames.artHash,
          artEdge: subGames.artEdge,
        })
        .from(subGames),
      store.list('rules/'),
      store.list('site/rules/'),
      store.list('art/'),
      db.select({ key: rulebookText.key, text: rulebookText.text }).from(rulebookText),
    ]);
    const keyAt = pathsOf(rows);
    strayPdfs(pdfs, sitePdfs, keyAt, deps.expected === 'production', problems, log);
    const stored = new Map(texts.map((t) => [t.key, t.text]));
    const recorded = new Map(rows.map((r) => [r.key, r]));
    const present = booksAt(keyAt, [...pdfs, ...sitePdfs], problems);
    // A book whose size is the recorded one, with its hash and text, is what an earlier run wrote.
    const unchanged = (b: Book) => {
      const row = recorded.get(b.key);
      return row?.size === b.file.size && row.hash != null && stored.has(b.key);
    };
    books = present.filter((b) => !unchanged(b));
    others = present.filter(unchanged).map((b) => [b.key, stored.get(b.key)!] as const);
    if (others.length > 0) log(`${others.length} rulebook(s) unchanged since they were indexed; not read.`);
    insideSubs = inside;
    art = await artToWrite(
      store,
      shelf,
      inside,
      pictures,
      deps.expected,
      problems,
      deps.edge,
      dryRun ? log : undefined,
    );
  } else {
    const [found, rows, stored] = await Promise.all([
      db.select({ id: games.id }).from(games).where(eq(games.id, game)),
      db.select({ key: rulebooks.key, inSite: rulebooks.inSite }).from(rulebooks).where(eq(rulebooks.gameId, game)),
      db
        .select({ key: rulebookText.key, text: rulebookText.text, gameId: rulebooks.gameId })
        .from(rulebookText)
        .innerJoin(rulebooks, eq(rulebooks.key, rulebookText.key)),
    ]);
    if (found.length === 0) throw new Error(`no game ${game} in this database`);
    // A caller asks for one game to index its rulebook: with none, nothing would be.
    if (rows.length === 0)
      throw new Error(`game ${game} has no rulebook in this database, so there is nothing to index`);
    const keyAt = pathsOf(rows);
    const folders = new Set([...keyAt.keys()].map((path) => path.slice(0, path.lastIndexOf('/') + 1)));
    const files = (await Promise.all([...folders].map((folder) => store.list(folder)))).flat();
    books = booksAt(keyAt, files, problems);
    others = stored.filter((r) => r.gameId !== game).map((r) => [r.key, r.text] as const);
  }

  if (dryRun) {
    for (const { file } of books) log(`would read ${file.path} (${file.size} bytes)`);
    const total = books.reduce((sum, b) => sum + b.file.size, 0);
    for (const problem of problems) log(`problem: ${problem}`);
    log(
      `dry run: ${books.length} rulebook(s) (${total} bytes) and the pictures listed above would be read; nothing was read or written.`,
    );
    return { rulebooks: 0, art: 0 };
  }
  const files: Array<{ key: string; size: number; hash: string; text: string }> = [];
  for (const { key, file } of books) {
    const bytes = await store.read(file);
    files.push({ key, size: bytes.length, hash: contentHash(bytes), text: await deps.extract(bytes, key) });
    log(`${key}: ${bytes.length} bytes, ${files.at(-1)!.text.length} characters of text`);
  }
  problems.push(...qualityProblems(new Map(files.map((f) => [f.key, f.text])), dictionary, others));

  if (problems.length > 0)
    throw new Error(
      `the files break their rules, so nothing was written:\n${problems.map((p) => `  ${p}`).join('\n')}`,
    );

  for (const { key, size, hash, text } of files) {
    await db.batch([
      db.update(rulebooks).set({ size, hash }).where(eq(rulebooks.key, key)),
      db
        .insert(rulebookText)
        .values({ key, text })
        .onConflictDoUpdate({ target: rulebookText.key, set: { text: sql`excluded.text` } }),
    ]);
  }
  for (const { id, path, hash, edge } of art) {
    const set = { artPath: path, artHash: hash, artEdge: edge };
    const sub = insideSubs.find((s) => subArtId(s.gameId, s.slug) === id);
    if (sub)
      await db
        .update(subGames)
        .set(set)
        .where(and(eq(subGames.gameId, sub.gameId), eq(subGames.slug, sub.slug)));
    else await db.update(games).set(set).where(eq(games.id, id));
  }
  log(`${files.length} rulebook(s) and ${art.length} picture(s) recorded.`);
  return { rulebooks: files.length, art: art.length };
}

/** A box art's edge colour, reading it with sharp (a native library, loaded when a run needs it). */
export const edgeOfBytes: IndexDeps['edge'] = async (bytes) => edgeColour(bytes, (await import('sharp')).default);

/** The command's environments and game, from its arguments: `[preview|production ...] [--game <id>]`. */
export function parseArgs(args: readonly string[]): { names: string[]; game?: string; dryRun?: boolean } {
  const parsed: { names: string[]; game?: string; dryRun?: boolean } = { names: [] };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--game') {
      const id = args[++i];
      // The id goes into a query and the log: held to a game id's shape where it enters.
      if (id === undefined || !SLUG_RE.test(id))
        throw new Error('--game needs a game id: lowercase letters, digits and dashes');
      parsed.game = id;
    } else if (arg === '--dry-run') parsed.dryRun = true;
    else if (arg.startsWith('-') || parsed.names.includes(arg)) {
      throw new Error(`unknown argument "${arg}" (supported: preview|production, --game <id>, --dry-run)`);
    } else parsed.names.push(arg);
  }
  return parsed;
}

/**
 * The command: indexes the store into each environment's database named (one
 * run of reads shared by all, held to MAX_READ_BYTES), and returns its log lines.
 */
export async function run(env: Env, args: string[], log: (line: string) => void = console.log): Promise<string> {
  const { names, game, dryRun } = parseArgs(args);
  const store = cachedReads(limitedReads(vercelStore(env.BLOB_READ_WRITE_TOKEN)));
  const dictionary = loadDictionary(join(import.meta.dirname, '..', 'public', 'words'));
  const done: string[] = [];
  for (const name of names.length > 0 ? names : [undefined]) {
    const { expected, conn } = databaseFor(env, name);
    const { db, client } = open(conn);
    try {
      const indexed = await indexFiles(
        { db, expected, store, dictionary, extract: rulesTextOf, edge: edgeOfBytes, log },
        { game, dryRun },
      );
      done.push(
        dryRun
          ? `index-files: dry run for ${expected ?? 'the development database'}, nothing read or written.`
          : `index-files: ${indexed.rulebooks} rulebooks and ${indexed.art} pictures recorded in ${expected ?? 'the development database'}${game === undefined ? '' : `, for ${game} alone`}.`,
      );
    } finally {
      client.close();
    }
  }
  return done.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await run(process.env, process.argv.slice(2)));
}
