// Records what Vercel Blob holds in the database (#384): for each rulebook
// its PDF's size, hash and extracted text (`rulebooks`, `rulebook_text`), and
// for each game the path and hash of its box art (`games`). The games answer
// carries the sizes and hashes to the page and the service worker; the rules
// assistant and the eval read the text. Nothing is written until every file
// has been read and checked:
//
//   - a rulebook the database names must be in the store at its path
//     (site/rules/<key>.pdf where `rulebooks.in_site`, else rules/<key>.pdf),
//     and a PDF under rules/ or site/rules/ no rulebook names is refused (a
//     renamed one that left its old file behind);
//   - every game on the shelf or on its way must have box art (a move on the
//     site fetches it, api/_resolvers/moves.ts, so only a game imported or
//     moved some other way can lack it; the refusal names it and the
//     commands that put its art there), and a picture
//     under art/ no game owns is refused; where a game has several (a
//     replaced picture), the newest is the one, and its contents must hash
//     to the hash in its name;
//   - each text must pass the quality check (scripts/rules-text-quality.mjs):
//     pages marked in order, real words, no stray OCR letters, and no two
//     rulebooks sharing most of their text. A garbled extraction fails the
//     run here, naming it, and no row is written.
//
// Then each rulebook is written in a batch of its own and each game's art in
// a statement of its own, so a run is safe to run again (it is how a changed
// file is picked up), and one stopped halfway leaves rows that are each whole.
//
//   node scripts/index-files.ts preview|production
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
import { eq, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { open, recordedEnvironment, type Env } from '../api/_db/connection.ts';
import { checkEnvironment, type DbEnvironment } from '../api/_db/environment.ts';
import { games, rulebooks, rulebookText } from '../api/_db/schema.ts';
import { contentHash, parseArtPath, parseRulebookPath, storedRulebookPath } from '../api/_lib/blobFiles.ts';
import { vercelStore, type BlobFile, type BlobStore } from './blob-store.ts';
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
  log?: (line: string) => void;
}

/** What a run wrote. */
export interface Indexed {
  rulebooks: number;
  art: number;
}

/** The newest file of each game's pictures, by the game's id, and the pictures no game owns. */
function artOf(files: BlobFile[], gameIds: ReadonlySet<string>) {
  const newest = new Map<string, { file: BlobFile; hash: string }>();
  const problems: string[] = [];
  for (const file of files) {
    const parsed = parseArtPath(file.path);
    if (parsed === null) problems.push(`${file.path} isn't named <game id>-<hash>.webp`);
    else if (!gameIds.has(parsed.gameId)) problems.push(`${file.path} is no game's`);
    else if ((newest.get(parsed.gameId)?.file.uploadedAt ?? -1) < file.uploadedAt) {
      newest.set(parsed.gameId, { file, hash: parsed.hash });
    }
  }
  return { newest, problems };
}

/**
 * Reads the store and the database's rows, checks every file, and writes
 * what it found; throws, writing nothing, listing each rule broken.
 */
export async function indexFiles(deps: IndexDeps): Promise<Indexed> {
  const { db, store, dictionary } = deps;
  const log = deps.log ?? (() => {});
  checkEnvironment(await recordedEnvironment(db), deps.expected);

  const [books, shelf, pdfs, sitePdfs, pictures] = await Promise.all([
    db.select({ key: rulebooks.key, inSite: rulebooks.inSite }).from(rulebooks),
    db.select({ id: games.id, name: games.name, status: games.status }).from(games),
    store.list('rules/'),
    store.list('site/rules/'),
    store.list('art/'),
  ]);
  const problems: string[] = [];

  // Each rulebook's key, by its path.
  const keyAt = new Map(books.map((book) => [storedRulebookPath(book), book.key]));
  const pdfOf = new Map([...pdfs, ...sitePdfs].map((f) => [f.path, f]));
  for (const [folder, files] of [
    ['rules/', pdfs],
    ['site/rules/', sitePdfs],
  ] as const) {
    for (const { path } of files) {
      if (parseRulebookPath(path) === null) problems.push(`${path} isn't named ${folder}<key>.pdf`);
      else if (!keyAt.has(path)) problems.push(`${path} is no rulebook's`);
    }
  }
  for (const [path, key] of keyAt) if (!pdfOf.has(path)) problems.push(`rulebook ${key}: ${path} isn't in the store`);

  const { newest, problems: orphans } = artOf(pictures, new Set(shelf.map((g) => g.id)));
  problems.push(...orphans);
  const boxArt = ['npm run box-art --', deps.expected, '<game id>'].filter(Boolean).join(' ');
  for (const g of shelf) {
    if (!newest.has(g.id) && (g.status === 'owned' || g.status === 'arriving')) {
      problems.push(
        `${g.id}: ${g.name} is ${g.status === 'owned' ? 'in the collection' : 'on Coming Soon'} but its box art isn't in the store; cut it (${boxArt.replace('<game id>', g.id)}), upload it (npm run upload-files -- --art box-art), then index again`,
      );
    }
  }
  const art: Array<{ id: string; path: string; hash: string }> = [];
  for (const [id, { file, hash }] of newest) {
    if (contentHash(await store.read(file)) === hash) art.push({ id, path: file.path, hash });
    else problems.push(`${file.path}: its contents don't hash to the hash in its name`);
  }

  const files: Array<{ key: string; size: number; hash: string; text: string }> = [];
  for (const [path, key] of keyAt) {
    const file = pdfOf.get(path);
    if (!file) continue;
    const bytes = await store.read(file);
    files.push({ key, size: bytes.length, hash: contentHash(bytes), text: await deps.extract(bytes, key) });
    log(`${key}: ${bytes.length} bytes, ${files.at(-1)!.text.length} characters of text`);
  }
  problems.push(...qualityProblems(new Map(files.map((f) => [f.key, f.text])), dictionary));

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
  for (const { id, path, hash } of art) {
    await db.update(games).set({ artPath: path, artHash: hash }).where(eq(games.id, id));
  }
  log(`${files.length} rulebook(s) and ${art.length} picture(s) recorded.`);
  return { rulebooks: files.length, art: art.length };
}

/** The command: indexes the store into the environment's database, and returns its log line. */
export async function run(env: Env, args: string[], log: (line: string) => void = console.log): Promise<string> {
  const { expected, conn } = databaseFor(env, args[0]);
  const { db, client } = open(conn);
  try {
    const done = await indexFiles({
      db,
      expected,
      store: vercelStore(env.BLOB_READ_WRITE_TOKEN),
      dictionary: loadDictionary(join(import.meta.dirname, '..', 'public', 'words')),
      extract: rulesTextOf,
      log,
    });
    return `index-files: ${done.rulebooks} rulebooks and ${done.art} pictures recorded in ${expected ?? 'the development database'}.`;
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await run(process.env, process.argv.slice(2)));
}
