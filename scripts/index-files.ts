// Records Blob's contents in the database (#384): rulebook sizes, hashes and text, and
// game art. The games answer, assistant and eval use them. Nothing is written until every
// file passes.
//
//   node scripts/index-files.ts preview|production [preview|production] [--game <id>]
//
// Run by hand, with the Blob and database write tokens. The database must record
// the named environment (api/_db/environment.ts); unnamed means DEV_DB_PATH. Imports only
// what Node loads as-is.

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
import { must } from '../shared/must.ts';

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

/** Extra run options: `dryRun` lists files to read, reading and writing nothing. */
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
 * Advice after each unnamed file: Remove deletes its files (removal.ts),
 * so this is a failed delete or hand upload.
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
 * Rulebook PDFs no row names, refused under rules/. Under site/rules/
 * (site-found), refused only in production. The store is shared, but
 * site-moved games exist only there.
 */
function strayPdfs(
  { pdfs, sitePdfs }: { pdfs: readonly BlobFile[]; sitePdfs: readonly BlobFile[] },
  keyAt: ReadonlyMap<string, string>,
  { production, problems, log }: { production: boolean; problems: string[]; log: (line: string) => void },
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
 * Each game's newest art/ picture, hash-checked. Shelved or arriving games
 * without one are refused, naming the fix.
 */
/** A row's recorded picture. */
interface Recorded {
  artPath: string | null;
  artHash: string | null;
  artEdge: string | null;
}

/** The games, those inside them, and the pictures the store holds for them. */
interface ArtRows {
  shelf: ReadonlyArray<{ id: string; name: string; status: string } & Recorded>;
  inside: ReadonlyArray<{ gameId: string; slug: string } & Recorded>;
  pictures: BlobFile[];
}

/** How a run reads the pictures: its store, its environment, where it reports, and how it reads an edge. */
interface ArtReading {
  store: BlobStore;
  expected: DbEnvironment | undefined;
  problems: string[];
  edgeOf: IndexDeps['edge'];
  /** Given for a dry run: it says each picture it would read, and reads none. */
  wouldRead?: ((line: string) => void) | undefined;
}

/** The games the pages show a cover for that the store holds none for. */
function missingArt(
  shelf: ArtRows['shelf'],
  newest: ReadonlyMap<string, unknown>,
  expected: DbEnvironment | undefined,
): string[] {
  const boxArt = ['npm run box-art --', expected, '<game id>'].filter(Boolean).join(' ');
  return shelf
    .filter((g) => !newest.has(g.id) && (g.status === 'owned' || g.status === 'arriving'))
    .map(
      (g) =>
        `${g.id}: ${g.name} is ${g.status === 'owned' ? 'in the collection' : 'on Coming Soon'} but its box art isn't in the store; cut it (${boxArt.replace('<game id>', g.id)}), upload it (npm run upload-files -- --art box-art), then index again`,
    );
}

async function artToWrite(
  { shelf, inside, pictures }: ArtRows,
  { store, expected, problems, edgeOf, wouldRead }: ArtReading,
) {
  const { newest, problems: orphans } = artOf(
    pictures,
    new Set([...shelf.map((g) => g.id), ...inside.map((s) => subArtId(s.gameId, s.slug))]),
  );
  problems.push(...orphans, ...missingArt(shelf, newest, expected));
  const art: Array<{ id: string; path: string; hash: string; edge: string }> = [];
  const recorded = new Map<string, Recorded>([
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

type Art = Awaited<ReturnType<typeof artToWrite>>;

/** What a run reads and writes, found before anything is read. */
interface Plan {
  books: Book[];
  art: Art;
  insideSubs: Array<{ gameId: string; slug: string }>;
  others: Array<readonly [string, string]>;
}

/** Every rulebook not yet indexed as the store holds it, and every picture not yet recorded. */
async function planAll(deps: IndexDeps, problems: string[], wouldRead: ArtReading['wouldRead']): Promise<Plan> {
  const { db, store } = deps;
  const log = deps.log ?? (() => {});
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
  strayPdfs({ pdfs, sitePdfs }, keyAt, { production: deps.expected === 'production', problems, log });
  const stored = new Map(texts.map((t) => [t.key, t.text]));
  const recorded = new Map(rows.map((r) => [r.key, r]));
  const present = booksAt(keyAt, [...pdfs, ...sitePdfs], problems);
  // A book whose size is the recorded one, with its hash and text, is what an earlier run wrote.
  const unchanged = (b: Book) => {
    const row = recorded.get(b.key);
    return row?.size === b.file.size && row.hash != null && stored.has(b.key);
  };
  const others = present.filter(unchanged).map((b) => [b.key, must(stored.get(b.key))] as const);
  if (others.length > 0) log(`${others.length} rulebook(s) unchanged since they were indexed; not read.`);
  const art = await artToWrite(
    { shelf, inside, pictures },
    { store, expected: deps.expected, problems, edgeOf: deps.edge, wouldRead },
  );
  return { books: present.filter((b) => !unchanged(b)), art, insideSubs: inside, others };
}

/** One game's rulebooks, and every other's stored text to compare them with. No art. */
async function planGame(deps: IndexDeps, game: string, problems: string[]): Promise<Plan> {
  const { db, store } = deps;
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
  if (rows.length === 0) throw new Error(`game ${game} has no rulebook in this database, so there is nothing to index`);
  const keyAt = pathsOf(rows);
  const folders = new Set([...keyAt.keys()].map((path) => path.slice(0, path.lastIndexOf('/') + 1)));
  const files = (await Promise.all([...folders].map((folder) => store.list(folder)))).flat();
  const others = stored.filter((r) => r.gameId !== game).map((r) => [r.key, r.text] as const);
  return { books: booksAt(keyAt, files, problems), art: [], insideSubs: [], others };
}

function reportDryRun(books: Book[], problems: string[], log: (line: string) => void): Indexed {
  for (const { file } of books) log(`would read ${file.path} (${file.size} bytes)`);
  const total = books.reduce((sum, b) => sum + b.file.size, 0);
  for (const problem of problems) log(`problem: ${problem}`);
  log(
    `dry run: ${books.length} rulebook(s) (${total} bytes) and the pictures listed above would be read; nothing was read or written.`,
  );
  return { rulebooks: 0, art: 0 };
}

interface Read {
  key: string;
  size: number;
  hash: string;
  text: string;
}

async function readBooks(deps: IndexDeps, books: Book[]): Promise<Read[]> {
  const log = deps.log ?? (() => {});
  const files: Read[] = [];
  for (const { key, file } of books) {
    const bytes = await deps.store.read(file);
    const text = await deps.extract(bytes, key);
    files.push({ key, size: bytes.length, hash: contentHash(bytes), text });
    log(`${key}: ${bytes.length} bytes, ${text.length} characters of text`);
  }
  return files;
}

/** Writes are per rulebook and art row, so a stopped run reruns safely. */
async function record(db: IndexDeps['db'], files: Read[], { art, insideSubs }: Plan) {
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
}

/**
 * Checks every file and writes findings; on any broken rule, writes nothing
 * and throws.
 *
 * With `game`, only its rulebooks, no art; text is compared with others'
 * stored `rulebook_text`.
 */
export async function indexFiles(deps: IndexDeps, { game, dryRun }: IndexOptions = {}): Promise<Indexed> {
  const { db, dictionary } = deps;
  const log = deps.log ?? (() => {});
  checkEnvironment(await recordedEnvironment(db), deps.expected);
  const problems: string[] = [];

  // Full runs skip unchanged files: Blob allows 10 GB a month (the Dec 19 pause). `--game` always reads.
  const plan =
    game === undefined ? await planAll(deps, problems, dryRun ? log : undefined) : await planGame(deps, game, problems);
  if (dryRun) return reportDryRun(plan.books, problems, log);

  const files = await readBooks(deps, plan.books);
  problems.push(...qualityProblems(new Map(files.map((f) => [f.key, f.text])), dictionary, plan.others));
  if (problems.length > 0)
    throw new Error(
      `the files break their rules, so nothing was written:\n${problems.map((p) => `  ${p}`).join('\n')}`,
    );

  await record(db, files, plan);
  log(`${files.length} rulebook(s) and ${plan.art.length} picture(s) recorded.`);
  return { rulebooks: files.length, art: plan.art.length };
}

/** A box art's edge colour, reading it with sharp (a native library, loaded when a run needs it). */
export const edgeOfBytes: IndexDeps['edge'] = async (bytes) => edgeColour(bytes, (await import('sharp')).default);

/** The command's environments and game, from its arguments: `[preview|production ...] [--game <id>]`. */
export function parseArgs(args: readonly string[]): { names: string[]; game?: string; dryRun?: boolean } {
  const parsed: { names: string[]; game?: string; dryRun?: boolean } = { names: [] };
  for (let i = 0; i < args.length; i++) {
    const arg = must(args[i]);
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
 * Indexes into each named environment (shared reads, held to MAX_READ_BYTES);
 * returns log lines.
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
