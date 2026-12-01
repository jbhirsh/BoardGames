// The fill-in run's write-up job (.github/workflows/fill-in.yml, #391): drafts
// a collection game's write-up and saves it in `write_up_drafts` for the
// owner to review in the game's Fill in box, exactly as the site's Draft now
// does. It calls the same code: the game's sources are read, and the draft
// saved, by api/_db/writeUpStore.ts, and the request, its checks and its
// refusals are api/_lib/writeUpRun.ts's, so a draft is the same wherever it is
// asked for. It reads the game, and the text of its rulebooks, from the
// production database with that database's write token, and signs in to
// Claude as the workflow's identity does (no stored key: the SDK trades the
// job's identity token, which the workflow fetched just before).
//
//   node scripts/fill-in-write-up.ts <game id>
//
// The id comes from the workflow's input, which anyone who can start a
// workflow chooses (the site's dispatch token can start any workflow on main):
// held here to a game id's shape, and to a game on Coming Soon or the shelf,
// before anything is read or written.
//
// The job's result is one line (a draft's "Drafted: 3 sections, 2 to check",
// or why not: no rulebook or description, the spend cap, the model declined,
// timed out). It is written to the step's output `summary`, which the
// workflow puts in the name of its last step, "Result: …": that name is what
// the site reads back (api/_lib/github.ts, RESULT_PREFIX), as its token can
// read a run's jobs but not its check runs. A refusal exits 1, so the job and
// the run show as failed, and an email says so. Anything unexpected is
// reported in words with no detail, and thrown, for the log.
//
// Imports only what Node loads as it stands (no Sentry; its siblings by
// their `.ts` names).

import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { Env } from '../api/_db/connection.ts';
import { games } from '../api/_db/schema.ts';
import { COLLECTION, saveDraft, sourceOf } from '../api/_db/writeUpStore.ts';
import { CLAUDE_MAX_RETRIES } from '../api/_lib/claude.ts';
import { oneLine } from '../api/_lib/github.ts';
import { SLUG_RE } from '../api/_lib/slug.ts';
import { requestDraft } from '../api/_lib/writeUp.ts';
import { draftFrom, DraftRefused, type Ask } from '../api/_lib/writeUpRun.ts';
import { openFor } from './db.ts';

/** What a run reaches outside itself. */
export interface WriteUpDeps {
  db: LibSQLDatabase;
  ask: Ask;
  now?: () => number;
}

/** What the job came to: whether a draft was saved, and its one line. */
export interface Outcome {
  ok: boolean;
  line: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "Drafted: 3 sections, 2 to check": what was drafted, and how many names and numbers no source holds. */
export function draftedLine(sections: number, toCheck: number): string {
  return `Drafted: ${plural(sections, 'section')}${toCheck > 0 ? `, ${toCheck} to check` : ''}`;
}

/** Drafts the game's write-up and saves it, answering what came of it; a refusal is an outcome, not a throw. */
export async function draftGame(deps: WriteUpDeps, id: string): Promise<Outcome> {
  const { db, ask, now = Date.now } = deps;
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) return { ok: false, line: 'No draft: the game is no longer on the site.' };
  if (!(COLLECTION as readonly string[]).includes(game.status)) {
    return { ok: false, line: "No draft: the game isn't on Coming Soon or the shelf." };
  }
  try {
    const { sections, unsourced } = await draftFrom(ask, await sourceOf(db, game), { now });
    // The game may have been removed or moved while Claude drafted: the save checks as it writes.
    if (!(await saveDraft(db, { gameId: game.id, sections, unsourced, createdAt: now() }))) {
      return { ok: false, line: 'No draft: the game was moved or removed while it was drafted.' };
    }
    return { ok: true, line: draftedLine(sections.length, unsourced.flat().length) };
  } catch (err) {
    if (err instanceof DraftRefused) return { ok: false, line: err.line };
    throw err;
  }
}

/** The line a step's output carries: one line, as the site reads it. */
const outputLine = (line: string) => oneLine(line) ?? 'No result';

/** Where the job's result goes: the step's output file (`GITHUB_OUTPUT`), or the log. */
function writeResult(env: Env, line: string): void {
  const text = outputLine(line);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `summary=${text}\n`);
  console.log(text);
}

/** The real thing: Claude signed in from the environment (the SDK trades the identity token), with its own retries off. */
function realDeps(db: LibSQLDatabase): WriteUpDeps {
  const claude = new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES });
  return { db, ask: (source, timeoutMs) => requestDraft(claude, source, { timeoutMs }) };
}

/** The job: its exit code, the result line written before it returns. */
export async function run(env: Env, args: string[], deps?: (db: LibSQLDatabase) => WriteUpDeps): Promise<number> {
  const id = args[0];
  if (args.length !== 1 || id === undefined || !SLUG_RE.test(id)) {
    writeResult(env, "No draft: that isn't a game id.");
    return 1;
  }
  const { db, client } = await openFor(env, 'production');
  try {
    const used = deps?.(db) ?? realDeps(db);
    const outcome = await draftGame(used, id);
    writeResult(env, outcome.line);
    return outcome.ok ? 0 : 1;
  } catch (err) {
    writeResult(env, "The draft job failed before it could draft: see the run's log.");
    throw err;
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.env, process.argv.slice(2));
}
