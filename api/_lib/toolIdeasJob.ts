// The fill-in run's tools job (#391, #503): Claude suggests tools (toolIdeas.ts) for a coming
// or shelf game, saved in `tool_ideas`. Reads public GitHub issues, read only. Refusals are
// results. Earlier ideas' names go to Claude, so none repeats.
//
// Imports only what Node loads.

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

/** Suggests and saves tools; a refusal is an outcome, not a throw. */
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

/** One page of the repo's issues and PRs, newest first. Throws on an unexpected answer. */
async function issuePage(page: number, fetchFn: typeof fetch): Promise<Record<string, unknown>[]> {
  const response = await fetchFn(`https://api.github.com/repos/${REPO}/issues?state=all&per_page=100&page=${page}`, {
    headers: { accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`GitHub's issues answered ${response.status}`);
  const body: unknown = await response.json();
  if (!Array.isArray(body)) throw new Error("GitHub's issues answered something that isn't a list");
  return body as Record<string, unknown>[];
}

/** The item as an issue naming the game, or null: a PR, or one that doesn't name it. */
function issueNaming(item: Record<string, unknown>, name: string): IssueRef | null {
  const { number, title, state, pull_request: pull, body } = item;
  if (pull !== undefined || typeof number !== 'number' || typeof title !== 'string') return null;
  const text = `${title}\n${typeof body === 'string' ? body : ''}`;
  return mentions(text, name) ? { number, open: state === 'open', title } : null;
}

/**
 * The repo's issues (not PRs) naming the game, newest first. Throws on an unexpected answer, or
 * the job would suggest what's filed.
 */
export async function gameIssues(name: string, fetchFn: typeof fetch = fetch): Promise<IssueRef[]> {
  const found: IssueRef[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const body = await issuePage(page, fetchFn);
    found.push(...body.flatMap((item) => issueNaming(item, name) ?? []));
    if (body.length < 100) break;
  }
  return found;
}
