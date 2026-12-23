// The blind rulebook eval (#391): for each game whose rulebook is already
// indexed, searches as if it were missing (this site and the Blob store's host
// are blocked as in a real search, scripts/rulebook-sources.json), fetches the
// copy the search would put up for approval, and compares its text with the
// stored `rulebook_text`. It counts each game's outcome: found the same
// rulebook, found the same game's rules in another printing (a short Claude
// call says so, eval/find-rulebook/sameGame.ts), found none, found a wrong one
// (eval/find-rulebook/overlap.ts says where the line is), and reports the hit
// rate: the same file or the same game, which the owner would approve. No gate on the first run: it is the baseline.
//
// Real Claude calls with web search, about six cents a find and about $4
// for the sixty games the site holds, so it is run once before the rulebook
// jobs merge and then only by hand, with the owner's yes: `npm run
// eval:find-rulebook` (add `--limit 5` for a few games, or `--games catan,uno` for named ones). Calls the API
// directly, on paid credits, not the owner's plan as the graded evals do: signed
// in by the eval's own ANTHROPIC_API_KEY locally, or workload identity. Reads
// the preview database with its read-only token (TURSO_DATABASE_URL and
// TURSO_READ_TOKEN), or DEV_DB_PATH.
//
// Writes eval/find-rulebook/results.json. Runs only when executed.

import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { eq } from 'drizzle-orm';
import { connection, open, recordedEnvironment, type Env } from '../../api/_db/connection.ts';
import { CLAUDE_MAX_RETRIES } from '../../api/_lib/claude.ts';
import { checkEnvironment } from '../../api/_db/environment.ts';
import { games, rulebooks, rulebookText } from '../../api/_db/schema.ts';
import { pick, rank, type Candidate } from '../../api/_lib/rulebookFind.ts';
import { fetchPdf } from '../../api/_lib/rulebookPreview.ts';
import { realSearch, type Wanted } from '../../api/_lib/rulebookSearch.ts';
import sources from '../../scripts/rulebook-sources.json' with { type: 'json' };
import { rulesTextOf } from '../../scripts/extract-rules-text.mjs';
import { classify, overlap, tally, type Outcome } from './overlap.ts';
import { realJudge } from './sameGame.ts';

/** One game's blind search. */
export interface GameOutcome {
  id: string;
  outcome: Outcome;
  host: string | null;
  /** The copy the search put up, so a miss can be looked at. */
  url: string | null;
  overlap: number | null;
  /** For a game that found nothing right: what the search reported, in a line. */
  why: string | null;
}

/** Why a search put nothing up: no report, no candidate, or the first one failing a check. */
export function whyNone(reported: unknown, ranked: readonly Candidate[]): string {
  if (reported === null) return 'the search never reported';
  const top = ranked[0];
  if (top === undefined) return 'it reported no usable candidate';
  const failed = (['game', 'edition', 'english', 'complete'] as const)
    .filter((k) => !top[k].ok)
    .map((k) => `${k}: ${top[k].note}`);
  return `${top.host} failed ${failed.join('; ')}`;
}

const USAGE = 'usage: npm run eval:find-rulebook [-- --limit <n> | --games <id>,<id>,…]';

/** What `argv` asks of the eval: how many games to search, or which ones; every game when absent. */
export interface Selection {
  limit: number | null;
  games: string[] | null;
}

/** Parses `--limit <n>` or `--games <id>,<id>`: the games to search. */
export function parseSelection(argv: readonly string[]): Selection {
  if (argv.length === 0) return { limit: null, games: null };
  if (argv.length === 2 && argv[0] === '--games' && argv[1]!.split(',').every((g) => g !== '')) {
    return { limit: null, games: argv[1]!.split(',') };
  }
  const n = Number(argv[1]);
  if (argv[0] !== '--limit' || argv.length !== 2 || !Number.isInteger(n) || n < 1) throw new Error(USAGE);
  return { limit: n, games: null };
}

/** What the eval reaches outside itself. */
export interface BlindDeps {
  search: (wanted: Wanted) => Promise<unknown>;
  fetchPdf: (url: string) => Promise<Uint8Array>;
  textOf: (bytes: Uint8Array, key: string) => Promise<string>;
  /** Whether a found text is the stored one's game, which text overlap can't tell for another printing. */
  sameGame: (name: string, stored: string, found: string) => Promise<boolean>;
}

/** One game's blind search against its stored text. */
export async function blindSearch(
  deps: BlindDeps,
  game: Wanted & { id: string },
  stored: string,
): Promise<GameOutcome> {
  const reported = await deps.search(game);
  const ranked = rank(reported, sources);
  const best = pick(ranked);
  if (best === null) {
    return { id: game.id, outcome: 'none', host: null, url: null, overlap: null, why: whyNone(reported, ranked) };
  }
  try {
    const foundText = await deps.textOf(await deps.fetchPdf(best.url), game.id);
    const found = overlap(stored, foundText);
    if (classify(found) === 'same')
      return { id: game.id, outcome: 'same', host: best.host, url: best.url, overlap: found, why: null };
    // Under the same-text line the game decides: its own rules in another printing are a find, another game's are not.
    const outcome = (await deps.sameGame(game.name, stored, foundText)) ? 'different-edition' : 'wrong';
    return { id: game.id, outcome, host: best.host, url: best.url, overlap: found, why: null };
  } catch (e) {
    // A pick that couldn't be fetched or read is one the owner could not have approved.
    const why = e instanceof Error ? e.message : String(e);
    return { id: game.id, outcome: 'wrong', host: best.host, url: best.url, overlap: null, why };
  }
}

/**
 * The real search, fetch, extractor and judge. Search and judge share one
 * client: it trades the job's identity token for a Claude token once, and the
 * Console refuses the same token twice, so a second client's calls all fail
 * with a 401.
 */
export function realDeps(client = new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES })): BlindDeps {
  return {
    search: realSearch(client),
    fetchPdf: (url) => fetchPdf(url, sources.blocked),
    textOf: rulesTextOf,
    sameGame: realJudge(client),
  };
}

const RESULTS_FILE = fileURLToPath(new URL('./results.json', import.meta.url));

/** The eval: every indexed game searched blind, its outcome logged, the tally written to `out`. */
export async function main(env: Env, argv: string[], deps: BlindDeps = realDeps(), out = RESULTS_FILE): Promise<void> {
  const { limit, games: only } = parseSelection(argv);
  const conn = connection({
    TURSO_DATABASE_URL: env.TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN: env.TURSO_READ_TOKEN,
    DEV_DB_PATH: env.DEV_DB_PATH,
  });
  if (!conn) throw new Error('set TURSO_DATABASE_URL and TURSO_READ_TOKEN (a read-only token), or DEV_DB_PATH');
  const { db, client } = open(conn);
  try {
    checkEnvironment(await recordedEnvironment(db), env.TURSO_DATABASE_URL ? 'preview' : undefined);
    const rows = await db
      .select({
        id: games.id,
        name: games.name,
        bggId: games.bggId,
        players: games.players,
        minPlayers: games.minPlayers,
        maxPlayers: games.maxPlayers,
        description: games.description,
        text: rulebookText.text,
      })
      .from(games)
      .innerJoin(rulebooks, eq(rulebooks.key, games.id))
      .innerJoin(rulebookText, eq(rulebookText.key, rulebooks.key));
    const results: GameOutcome[] = [];
    const chosen = only ? rows.filter((r) => only.includes(r.id)) : rows.slice(0, limit ?? rows.length);
    for (const row of chosen) {
      const wanted = {
        id: row.id,
        name: row.name,
        bggId: row.bggId,
        players: row.players ?? `${row.minPlayers} to ${row.maxPlayers}`,
        description: row.description,
      };
      const result = await blindSearch(deps, wanted, row.text);
      console.log(
        `${result.id}: ${result.outcome}${result.url ? ` (${result.url}, overlap ${result.overlap?.toFixed(2) ?? 'n/a'})` : ''}${result.why ? `: ${result.why}` : ''}`,
      );
      results.push(result);
    }
    const summary = tally(results.map((r) => r.outcome));
    console.log(
      `\n${results.length} games: ${JSON.stringify(summary.counts)}; hit rate ${(summary.hitRate * 100).toFixed(0)}%`,
    );
    writeFileSync(out, JSON.stringify({ ...summary, results }, null, 2));
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.env, process.argv.slice(2));
}
