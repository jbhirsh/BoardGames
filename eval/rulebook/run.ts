// The blind rulebook eval (#391): for each game whose rulebook is already
// indexed, searches as if it were missing (this site and the Blob store's host
// are blocked as in a real search, scripts/rulebook-sources.json), fetches the
// copy the search would put up for approval, and compares its text with the
// stored `rulebook_text`. It counts each game's outcome: found the same
// rulebook, found a different edition, found none, found a wrong one
// (eval/rulebook/overlap.ts says where the lines are), and reports the hit
// rate. No gate on the first run: it is the baseline.
//
// Real Claude calls with web search, about six cents a find and about $4
// for the sixty games the site holds, so it is run once before the rulebook
// jobs merge and then only by hand, with the owner's yes: `npm run
// eval:rulebook` (add `--limit 5` for a few games). Signs in as the other
// evals do (the eval's own ANTHROPIC_API_KEY locally, workload identity in
// CI) and reads the preview database with its read-only token (TURSO_DATABASE_URL
// and TURSO_READ_TOKEN), or DEV_DB_PATH.
//
// Writes eval/rulebook/results.json. Runs only when executed.

import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { eq } from 'drizzle-orm';
import { connection, open, recordedEnvironment, type Env } from '../../api/_db/connection.ts';
import { checkEnvironment } from '../../api/_db/environment.ts';
import { games, rulebooks, rulebookText } from '../../api/_db/schema.ts';
import { pick, rank } from '../../api/_lib/rulebookFind.ts';
import { fetchPdf } from '../../scripts/preview-rulebook.ts';
import { realSearch, type Wanted } from '../../scripts/find-rulebook.ts';
import { rulesTextOf } from '../../scripts/extract-rules-text.mjs';
import sources from '../../scripts/rulebook-sources.json' with { type: 'json' };
import { classify, overlap, tally, type Outcome } from './overlap.ts';

/** One game's blind search. */
export interface GameOutcome {
  id: string;
  outcome: Outcome;
  host: string | null;
  overlap: number | null;
}

/** Parses `--limit <n>`: how many games to search; all when absent. */
export function parseLimit(argv: readonly string[]): number | null {
  if (argv.length === 0) return null;
  const n = Number(argv[1]);
  if (argv[0] !== '--limit' || argv.length !== 2 || !Number.isInteger(n) || n < 1) {
    throw new Error('usage: npm run eval:rulebook [-- --limit <n>]');
  }
  return n;
}

/** What the eval reaches outside itself. */
export interface BlindDeps {
  search: (wanted: Wanted) => Promise<unknown>;
  fetchPdf: (url: string) => Promise<Uint8Array>;
  textOf: (bytes: Uint8Array, key: string) => Promise<string>;
}

/** One game's blind search against its stored text. */
export async function blindSearch(
  deps: BlindDeps,
  game: Wanted & { id: string },
  stored: string,
): Promise<GameOutcome> {
  const best = pick(rank(await deps.search(game), sources));
  if (best === null) return { id: game.id, outcome: 'none', host: null, overlap: null };
  try {
    const found = overlap(stored, await deps.textOf(await deps.fetchPdf(best.url), game.id));
    return { id: game.id, outcome: classify(found), host: best.host, overlap: found };
  } catch {
    // A pick that couldn't be fetched or read is one the owner could not have approved.
    return { id: game.id, outcome: 'wrong', host: best.host, overlap: null };
  }
}

const RESULTS_FILE = fileURLToPath(new URL('./results.json', import.meta.url));

/** The eval: every indexed game searched blind, its outcome logged, the tally written to `out`. */
export async function main(
  env: Env,
  argv: string[],
  deps: BlindDeps = { search: realSearch(), fetchPdf, textOf: rulesTextOf },
  out = RESULTS_FILE,
): Promise<void> {
  const limit = parseLimit(argv);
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
    for (const row of rows.slice(0, limit ?? rows.length)) {
      const wanted = {
        id: row.id,
        name: row.name,
        bggId: row.bggId,
        players: row.players ?? `${row.minPlayers} to ${row.maxPlayers}`,
        description: row.description,
      };
      const result = await blindSearch(deps, wanted, row.text);
      console.log(`${result.id}: ${result.outcome}${result.host ? ` (${result.host})` : ''}`);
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
