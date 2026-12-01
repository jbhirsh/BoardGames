// The fill-in run's publish step (.github/workflows/fill-in.yml, #391),
// started only by the owner's Approve in the game's Fill in box: puts the
// previewed PDF in Blob, records it as the game's rulebook, and indexes it
// (its text, size and hash, after the text-quality check), so the game's
// Rules link opens it, it saves for offline and the rules chat answers from it.
//
//   node scripts/publish-rulebook.ts <game id> <review folder> production
//
// The folder is the preview job's artifact, downloaded: the PDF here is the
// one the owner saw, and `review.json` must name this game and the PDF's own
// size and hash. In order:
//   1. the PDF goes to `site/rules/<game id>.pdf` (never over another file);
//   2. its `rulebooks` row is inserted with `in_site` and no size or hash, so
//      the page still treats it as missing and the Rules link stays the web
//      search until the index has read it;
//   3. the index runs for that game alone (scripts/index-files.ts, --game),
//      under the workflow's `index-files-production` concurrency group;
//   4. a failure at 2 or 3 deletes the row and the PDF again, so a refused
//      rulebook leaves nothing behind (an unnamed PDF would fail the next
//      production index), and says why in the result line.
// The Blob token and the production database's write token are the
// repository secrets Index files holds. The id is the workflow's input,
// held to an id's shape and to a game with no rulebook.
//
// Outputs: `published` (true or false) and `summary`. Imports only what
// Node loads as it stands.

import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { and, eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { z } from 'zod';
import type { Env } from '../api/_db/connection.ts';
import { games, rulebooks } from '../api/_db/schema.ts';
import { COLLECTION } from '../api/_db/writeUpStore.ts';
import { contentHash, rulebookPath } from '../api/_lib/blobFiles.ts';
import { oneLine } from '../api/_lib/github.ts';
import { SLUG_RE } from '../api/_lib/slug.ts';
import { vercelStore, type BlobStore } from './blob-store.ts';
import { openFor } from './db.ts';
import { rulesTextOf } from './extract-rules-text.mjs';
import { indexFiles } from './index-files.ts';
import { loadDictionary } from './rules-text-quality.ts';
import { isPdf } from './preview-rulebook.ts';

/** What the preview wrote that publishing checks the PDF against. */
const reviewShape = z.object({ game: z.string(), size: z.number().int().positive(), hash: z.string() });

/** How long browsers and the edge keep a rulebook, as upload-files.ts's. */
const RULEBOOK_MAX_AGE = 300;

export interface PublishDeps {
  db: LibSQLDatabase;
  store: BlobStore;
  /** Indexes the game's rulebook (indexFiles for that game alone); throws, writing nothing, if it breaks a rule. */
  index: (game: string) => Promise<void>;
}

export interface Published {
  ok: boolean;
  line: string;
}

const siteKey = (id: string) => `site/${rulebookPath(id)}`;

/** Publishes the previewed rulebook for `id`; a refusal is an outcome, not a throw. */
export async function publishRulebook(deps: PublishDeps, id: string, folder: string): Promise<Published> {
  const { db, store } = deps;
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) return { ok: false, line: 'Not published: the game is no longer on the site.' };
  if (!(COLLECTION as readonly string[]).includes(game.status))
    return { ok: false, line: "Not published: the game isn't on Coming Soon or the shelf." };
  if ((await db.select({ key: rulebooks.key }).from(rulebooks).where(eq(rulebooks.gameId, id))).length > 0)
    return { ok: false, line: 'Not published: the game already has a rulebook.' };

  let bytes: Uint8Array;
  try {
    const review = reviewShape.parse(JSON.parse(readFileSync(join(folder, 'review.json'), 'utf8')));
    bytes = new Uint8Array(readFileSync(join(folder, 'rulebook.pdf')));
    if (review.game !== id) return { ok: false, line: "Not published: the preview is for another game's rulebook." };
    if (!isPdf(bytes) || bytes.length !== review.size || contentHash(bytes) !== review.hash)
      return { ok: false, line: "Not published: the PDF isn't the one that was previewed." };
  } catch {
    return { ok: false, line: 'Not published: the preview is missing or unreadable (it expires after a few days).' };
  }

  const path = siteKey(id);
  await store.write(path, bytes, { contentType: 'application/pdf', maxAge: RULEBOOK_MAX_AGE, replace: false });
  try {
    await db
      .insert(rulebooks)
      .values({ key: id, gameId: id, subSlug: null, slug: null, label: null, position: 0, inSite: true });
    await deps.index(id);
  } catch (err) {
    // Only the row this call inserted, and each cleanup whatever the other does.
    const mine = and(eq(rulebooks.key, id), eq(rulebooks.gameId, id), eq(rulebooks.inSite, true));
    await db
      .delete(rulebooks)
      .where(mine)
      .catch(() => {});
    await store.remove(path);
    const why = err instanceof Error ? err.message.split('\n').slice(0, 2).join(' ') : 'it failed';
    return { ok: false, line: `Not published: the PDF was refused (${why})` };
  }
  return { ok: true, line: `Published: ${bytes.length} bytes, indexed` };
}

/** The job: its exit code. */
export async function run(env: Env, args: string[], deps?: (db: LibSQLDatabase) => PublishDeps): Promise<number> {
  const [id, folder, name] = args;
  const write = (ok: boolean, line: string) => {
    const text = oneLine(line) ?? 'No result';
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `published=${ok}\nsummary=${text}\n`);
    console.log(text);
  };
  if (args.length !== 3 || id === undefined || folder === undefined || !SLUG_RE.test(id) || name !== 'production') {
    write(false, "Not published: that isn't a game id, a folder and production.");
    return 1;
  }
  const { db, client } = await openFor(env, name);
  try {
    const store = vercelStore(env.BLOB_READ_WRITE_TOKEN);
    const used: PublishDeps = deps?.(db) ?? {
      db,
      store,
      index: async (game) => {
        await indexFiles(
          {
            db,
            store,
            expected: 'production',
            dictionary: loadDictionary(join(import.meta.dirname, '..', 'public', 'words')),
            extract: rulesTextOf,
            log: console.log,
          },
          { game },
        );
      },
    };
    const outcome = await publishRulebook(used, id, folder);
    write(outcome.ok, outcome.line);
    return outcome.ok ? 0 : 1;
  } catch (err) {
    write(false, "The publish job failed before it could finish: see the run's log.");
    throw err;
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.env, process.argv.slice(2));
}
