// The tools job of a fill-in run (#391, #503), Suggest more in the ideas'
// sheet: has Claude suggest the tools that would help at the table for a
// collection game (a score pad, a setup checklist, a round tracker;
// api/_lib/toolIdeas.ts says how) and saves them in `tool_ideas`, for the
// owner to read in the game's write-up sheet. It reads the game and its
// rulebooks' text from the database, and the titles of this repository's
// issues that mention the game from GitHub's public API (no token: the
// repository is public; it only ever reads, as the owner opens each idea as
// an issue by their own hand). A game on Coming Soon or the shelf only.
//
// Its result is one line ("Suggested: 2 tools", "No tools worth suggesting",
// or why not: no rulebook or description, the spend cap, the model declined,
// timed out). A refusal or nothing to suggest is a result, not a failure. A
// game whose ideas were all suggested or dismissed before gets none
// repeated: the names it already has go to Claude.
//
// Imports only what Node loads as it stands (no Sentry; its siblings by
// their `.ts` names).

export interface Outcome {
  ok: boolean;
  line: string;
}

/** "3 sections", "1 tool": a count and its noun. */
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

import { eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { games } from '../_db/schema.ts';
import { saveIdeas, seenNames } from '../_db/toolIdeasStore.ts';
import { COLLECTION, sourceOf } from '../_db/writeUpStore.ts';
import { haveFor, type IssueRef } from './toolIdeas.ts';
import { suggestFrom, ToolsRefused, type AskIdeas } from './toolIdeasRun.ts';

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
/** This repository, whose issues are read. */
const REPO = 'jbhirsh/BoardGames';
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
 * the game, newest first, read from GitHub's public API. Throws when GitHub doesn't
 * answer as documented: the job would suggest what was already filed.
 */
export async function gameIssues(name: string, fetchFn: typeof fetch = fetch): Promise<IssueRef[]> {
  const found: IssueRef[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const response = await fetchFn(`https://api.github.com/repos/${REPO}/issues?state=all&per_page=100&page=${page}`, {
      headers: { accept: 'application/vnd.github+json' },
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
