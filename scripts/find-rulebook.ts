// The fill-in run's rulebook search (.github/workflows/fill-in.yml, #391):
// one Claude conversation, with its web search and web fetch tools, looks for
// the game's rulebook PDF, reads each likely one itself and judges it (this
// game, its edition, English, the full rules), then reports its pick and up
// to two runners-up through one tool. Our code keeps only what a model
// shouldn't decide (api/_lib/rulebookFind.ts): https only, no blocked host,
// the ranking (the publisher's own site first), plain text fields.
//
//   node scripts/find-rulebook.ts <game id> <output folder>
//
// It writes `candidates.json` in the folder (the kept candidates; empty when
// nothing right was found) and, in the step's outputs, `found` (true or
// false) and `summary` (one line: "Found: <host>, the publisher's own site",
// or why not), which the workflow turns into the job's result line. A game
// that already has a rulebook is not searched. Claude signs in as the other
// jobs do (workload identity, no stored key); the database is only read, through
// the job's production token (no read-only one exists, so it can also
// write). Nothing is written to any store here.
//
// The game's id is the workflow's input, held to an id's shape and to a game
// on the wishlist, Coming Soon or the shelf before anything is read. Imports only what Node
// loads as it stands.

import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { Env } from '../api/_db/connection.ts';
import { games, rulebooks } from '../api/_db/schema.ts';
import { WRITE_UP_PLACES } from '../api/_db/writeUpStore.ts';
import { CLAUDE_MAX_RETRIES } from '../api/_lib/claude.ts';
import { oneLine } from '../api/_lib/github.ts';
import { pick, rank, REPORT_SCHEMA, SOURCE_WORDS, type Candidate, type Sources } from '../api/_lib/rulebookFind.ts';
import { SLUG_RE } from '../api/_lib/slug.ts';
import { openFor } from './db.ts';
import sources from './rulebook-sources.json' with { type: 'json' };

/** What the model is asked about. */
export interface Wanted {
  name: string;
  bggId: number | null;
  players: string;
  description: string;
}

/** What the search reaches outside itself: Claude, as one call that answers the tool's raw input. */
export interface FindDeps {
  db: LibSQLDatabase;
  /** Runs the conversation and answers what the report tool was given, or null if it never reported. */
  search: (wanted: Wanted) => Promise<unknown>;
  sources?: Sources;
}

export interface Found {
  found: boolean;
  line: string;
  candidates: Candidate[];
}

const FIND_MODEL = 'claude-haiku-5-5';
const FIND_MAX_TOKENS = 8000;
/** Search and fetch limits, from the plan: at most 5 searches and 4 PDFs. */
const MAX_SEARCHES = 5;
const MAX_FETCHES = 4;
/** How many turns the conversation may take (pauses for the server tools included). */
const MAX_TURNS = 8;

export const FIND_SYSTEM = `You find a board game's rulebook PDF on the web, for the owner of a personal collection to approve.
Search for the game's official English rulebook. Prefer the publisher's own site; a copy from elsewhere (BoardGameGeek's Files included) is acceptable when the publisher has none.
Read each likely PDF yourself before you judge it. If a PDF can't be opened (the fetch is refused, it is too large or it won't read), still report it when its listing says it is this game, set unreadable to true and say so in the notes: the owner will look at its pages. A rulebook you did read passes only if it is: this game; the edition the owner has; in English; and the full rules, not a summary, a quick-start sheet, a fan-made sheet or a score sheet.
When you have judged what you found, call report_candidates once with your pick first and up to two runners-up. Report a candidate you rejected with ok false and a short plain reason in its note. Report no candidates if nothing is right. Fields are short plain sentences with no links, no markup and no @names.`;

/** The game's request to the model. */
export const findPrompt = (w: Wanted) =>
  `Find the rulebook for "${w.name}"${w.bggId === null ? '' : ` (BoardGameGeek id ${w.bggId})`}, for ${w.players} players.\nThe owner's description of it: ${w.description}`;

/** Searches for the game's rulebook and answers what was kept. A refusal to search is an outcome, not a throw. */
export async function findRulebook(deps: FindDeps, id: string): Promise<Found> {
  const { db } = deps;
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) return { found: false, line: 'No search: the game is no longer on the site.', candidates: [] };
  if (!(WRITE_UP_PLACES as readonly string[]).includes(game.status))
    return { found: false, line: 'No search: the game was taken off the list.', candidates: [] };
  const has = await db.select({ key: rulebooks.key }).from(rulebooks).where(eq(rulebooks.gameId, id));
  if (has.length > 0) return { found: false, line: 'No search: the game already has a rulebook.', candidates: [] };

  const reported = await deps.search({
    name: game.name,
    bggId: game.bggId,
    players: game.players ?? `${game.minPlayers} to ${game.maxPlayers}`,
    description: game.description ?? '',
  });
  const candidates = rank(reported, deps.sources ?? (sources as Sources));
  const best = pick(candidates);
  if (best === null) {
    return {
      found: false,
      line:
        candidates.length === 0
          ? 'Nothing found: no rulebook turned up.'
          : 'Nothing right found: no copy passed its checks.',
      candidates,
    };
  }
  return { found: true, line: `Found: ${best.host}, ${SOURCE_WORDS[best.source].toLowerCase()}`, candidates };
}

/** The real search: Claude with its web tools and the one report tool, signed in from the environment. */
export function realSearch(
  sourcesIn: Sources = sources as Sources,
  client = new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES }),
) {
  return async (wanted: Wanted): Promise<unknown> => {
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: findPrompt(wanted) }];
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const response = await client.messages.create({
        model: FIND_MODEL,
        max_tokens: FIND_MAX_TOKENS,
        system: FIND_SYSTEM,
        output_config: { effort: 'low' },
        tools: [
          {
            type: 'web_search_20260209',
            name: 'web_search',
            max_uses: MAX_SEARCHES,
            blocked_domains: sourcesIn.blocked,
          },
          {
            type: 'web_fetch_20260209',
            name: 'web_fetch',
            max_uses: MAX_FETCHES,
            blocked_domains: sourcesIn.blocked,
            max_content_tokens: 15000,
          },
          {
            name: 'report_candidates',
            description: 'Report the rulebooks you found and judged, the best first. Call it once, last.',
            strict: true,
            input_schema: REPORT_SCHEMA as unknown as Anthropic.Tool.InputSchema,
          },
        ],
        messages,
      });
      const report = response.content.find((b) => b.type === 'tool_use' && b.name === 'report_candidates');
      if (report?.type === 'tool_use') return report.input;
      if (response.stop_reason !== 'pause_turn') {
        console.warn(`No report: the model stopped on ${response.stop_reason} after ${turn + 1} turn(s).`);
        return null;
      }
      messages.push({ role: 'assistant', content: response.content });
    }
    return null;
  };
}

const outputLine = (line: string) => oneLine(line) ?? 'No result';

function writeOutputs(env: Env, found: boolean, line: string): void {
  const text = outputLine(line);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `found=${found}\nsummary=${text}\n`);
  console.log(text);
}

/** The job: its exit code. A search that finds nothing is not a failure (the run goes on to the write-up). */
export async function run(env: Env, args: string[], deps?: (db: LibSQLDatabase) => FindDeps): Promise<number> {
  const [id, folder] = args;
  if (args.length !== 2 || id === undefined || folder === undefined || !SLUG_RE.test(id)) {
    writeOutputs(env, false, "No search: that isn't a game id.");
    return 1;
  }
  const { db, client } = await openFor(env, 'production');
  try {
    const used = deps?.(db) ?? { db, search: realSearch() };
    const result = await findRulebook(used, id);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, 'candidates.json'),
      JSON.stringify({ game: id, candidates: result.candidates }, null, 2),
    );
    writeOutputs(env, result.found, result.line);
    return 0;
  } catch (err) {
    writeOutputs(env, false, "The rulebook search failed before it could search: see the run's log.");
    throw err;
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.env, process.argv.slice(2));
}
