// The fill-in run's tools job (.github/workflows/fill-in.yml, #391): has
// Claude suggest the tools that would help at the table for a collection
// game (a score pad, a setup checklist, a round tracker; api/_lib/toolIdeas.ts
// says how) and saves them in `tool_ideas`, for the owner to read in the
// game's write-up sheet. It reads the game and its rulebooks' text from the
// production database with that database's write token, the titles of this
// repository's issues that mention the game with the workflow's own token
// (`issues: read`, nothing more), and signs in to Claude as the write-up job
// does (no stored key: the SDK trades the job's identity token).
//
//   node scripts/fill-in-tools.ts <game id>
//
// It only ever reads GitHub: the owner opens each idea as an issue by their
// own hand, so no token here can write one. The id comes from the workflow's
// input, which anyone who can start a workflow chooses: held here to a game
// id's shape, and to a game on Coming Soon or the shelf, before anything is
// read or written.
//
// The job's result is one line ("Suggested: 2 tools", "No tools worth
// suggesting", or why not: no rulebook or description, the spend cap, the
// model declined, timed out), written as the write-up job's is
// (fill-in-job.ts). A refusal or nothing to suggest is a result, not a
// failure: the job ends clean with its line, so the run isn't red for it. Anything unexpected is reported in words with no detail, and
// thrown, for the log. A game whose ideas were all suggested or dismissed
// before gets none repeated: the names it already has go to Claude.
//
// Imports only what Node loads as it stands (no Sentry; its siblings by
// their `.ts` names).

import { pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { Env } from '../api/_db/connection.ts';
import { games } from '../api/_db/schema.ts';
import { saveIdeas, seenNames } from '../api/_db/toolIdeasStore.ts';
import { COLLECTION, sourceOf } from '../api/_db/writeUpStore.ts';
import { CLAUDE_MAX_RETRIES } from '../api/_lib/claude.ts';
import { SLUG_RE } from '../api/_lib/slug.ts';
import { haveFor, requestIdeas, type IssueRef } from '../api/_lib/toolIdeas.ts';
import { suggestFrom, ToolsRefused, type AskIdeas } from '../api/_lib/toolIdeasRun.ts';
import { openFor } from './db.ts';
import { plural, writeResult, type Outcome } from './fill-in-job.ts';

/** What a run reaches outside itself. */
export interface ToolsDeps {
  db: LibSQLDatabase;
  ask: AskIdeas;
  /** This repository's issues that mention the game (by its name). */
  issues: (name: string) => Promise<IssueRef[]>;
  now?: () => number;
}

/** "Suggested: 2 tools". */
export const suggestedLine = (count: number) => `Suggested: ${plural(count, 'tool')}`;

/** What the job says when Claude found nothing worth a tool. */
export const NOTHING_LINE = 'No tools worth suggesting';

/** Suggests tools for the game and saves them, answering what came of it; a refusal is an outcome, not a throw. */
export async function suggestTools(deps: ToolsDeps, id: string): Promise<Outcome> {
  const { db, ask, now = Date.now } = deps;
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) return { ok: false, line: 'No ideas: the game is no longer on the site.' };
  if (!(COLLECTION as readonly string[]).includes(game.status)) {
    return { ok: false, line: "No ideas: the game isn't on Coming Soon or the shelf." };
  }
  try {
    const source = await sourceOf(db, game);
    const request = {
      ...source,
      have: haveFor(game.id, source.rulebooks.length > 0),
      seen: await seenNames(db, game.id),
      issues: await deps.issues(game.name),
    };
    const { ideas, dropped } = await suggestFrom(ask, request, { now });
    for (const why of dropped) console.log(`Dropped ${why}`);
    if (ideas.length === 0) return { ok: true, line: NOTHING_LINE };
    // The game may have been removed or moved while Claude answered: each save checks as it writes.
    const saved = await saveIdeas(db, game.id, ideas, now());
    if (saved === 0) return { ok: false, line: 'No ideas: the game was moved or removed while they were suggested.' };
    return { ok: true, line: suggestedLine(saved) };
  } catch (err) {
    if (err instanceof ToolsRefused) return { ok: false, line: err.line };
    throw err;
  }
}

/** How many of the repository's issues are read, a hundred a page: the newest. */
const PAGES = 5;
/** Only ends a hang. */
const GITHUB_TIMEOUT_MS = 15_000;

const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

/** Whether the text names the game: its name in any case, not inside a longer word. */
function mentions(text: string, name: string): boolean {
  const haystack = text.toLowerCase();
  const needle = name.toLowerCase();
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
    if (!isWordChar(haystack[at - 1]) && !isWordChar(haystack[at + needle.length])) return true;
  }
  return false;
}

/**
 * The repository's issues (never its pull requests) whose title or body names
 * the game, newest first, read with `token`. Throws when GitHub doesn't
 * answer as documented: the job would suggest what was already filed.
 */
export async function gameIssues(env: Env, name: string, fetchFn: typeof fetch = fetch): Promise<IssueRef[]> {
  const { GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token, GITHUB_API_URL: api = 'https://api.github.com' } = env;
  if (!repo || !token) throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are needed to read the repository’s issues');
  const found: IssueRef[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const response = await fetchFn(`${api}/repos/${repo}/issues?state=all&per_page=100&page=${page}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`GitHub's issues answered ${response.status}`);
    const body: unknown = await response.json();
    if (!Array.isArray(body)) throw new Error("GitHub's issues answered something that isn't a list");
    for (const item of body as Record<string, unknown>[]) {
      const { number, title, state, pull_request: pull } = item;
      if (pull !== undefined || typeof number !== 'number' || typeof title !== 'string') continue;
      const text = `${title}\n${typeof item.body === 'string' ? item.body : ''}`;
      if (mentions(text, name)) found.push({ number, open: state === 'open', title });
    }
    if (body.length < 100) break;
  }
  return found;
}

/** The real thing: Claude signed in from the environment (the SDK trades the identity token), with its own retries off. */
function realDeps(db: LibSQLDatabase, env: Env): ToolsDeps {
  const claude = new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES });
  return {
    db,
    ask: (source, timeoutMs) => requestIdeas(claude, source, { timeoutMs }),
    issues: (name) => gameIssues(env, name),
  };
}

/** The job: its exit code, the result line written before it returns. */
export async function run(env: Env, args: string[], deps?: (db: LibSQLDatabase) => ToolsDeps): Promise<number> {
  const id = args[0];
  if (args.length !== 1 || id === undefined || !SLUG_RE.test(id)) {
    writeResult(env, "No ideas: that isn't a game id.");
    return 1;
  }
  const { db, client } = await openFor(env, 'production');
  try {
    const used = deps?.(db) ?? realDeps(db, env);
    const outcome = await suggestTools(used, id);
    writeResult(env, outcome.line);
    return 0;
  } catch (err) {
    writeResult(env, "The tools job failed before it could suggest: see the run's log.");
    throw err;
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.env, process.argv.slice(2));
}
