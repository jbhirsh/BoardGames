// The owner's Find in the edit sheet (#391, #456): Mutation.startFillIn starts the
// fill-in workflow (.github/workflows/fill-in.yml) for a game on the wishlist,
// Coming Soon or the shelf, and Query.fillInRun says where the game's latest run stands.
// Both are the owner's alone, sent as JSON, like every write-up operation.
//
// The run is GitHub's: the site dispatches it (api/_lib/github.ts, with
// GITHUB_DISPATCH_TOKEN) and keeps only its id, in `fill_in_runs` (one row a
// game, the latest). Where the run stands is read from GitHub when the owner
// opens the game, never polled: queued or in progress is `running`; a run
// that ended is `succeeded` or `failed`, with each job's result line (the
// name of its "Result: …" step); a run GitHub no longer has is `none`.
//
// One run per game at a time, by one conditional write and no transaction:
//   1. a game with a run that is still going answers that run, starting
//      nothing (a second tap, or another tab);
//   2. otherwise the game's row is claimed (inserted, or updated only if it
//      is still the row that was read, its run id cleared), so of two taps
//      only one wins the claim and dispatches; the other re-reads and
//      answers the winner's run;
//   3. the dispatch's run id is then written under the same claim. A claim
//      with no run id is a start in flight: it counts as going for CLAIM_MS,
//      longer than the function can run, after which a start that never
//      finished is taken as dead.
// A dispatch GitHub refused, or that never left, puts the row back as it was
// (or deletes the claim), so the game is untouched, and answers in words. One
// that may have been accepted (it timed out or was cut off after the request
// went out, or answered 2xx without the run's id: GithubError.maybeStarted)
// keeps the claim, which counts as going for CLAIM_MS, so a tap meanwhile
// starts no second run; the owner is told to check GitHub, and Sentry has it
// (a 502 with its cause, errors.ts). A game removed while the
// dispatch ran loses its row, so the run just started is cancelled.
//
// A deployment without the token (a preview, api/_api.ts) is not an error:
// the query answers `available: false` and the start NOT_AVAILABLE (503),
// both worded for the box. Refusals, each with its own `extensions.code`:
//   - NOT_AVAILABLE (503): no token on this deployment;
//   - NOT_LISTED (409): the game was taken off the list;
//   - GAME_MOVED (409): it moved, or was removed, as the run started;
//   - DISPATCH_FAILED (502): GitHub wouldn't start the run;
//   - DISPATCH_UNCERTAIN (502): the run may have started: check GitHub;
//   - GITHUB_UNAVAILABLE (502): GitHub wouldn't say where the run stands;
//   - FORBIDDEN (403, context.ts's requireAdmin): not the owner, or not JSON.
// A 502 is reported to Sentry with GitHub's own failure behind it (errors.ts).

import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { fillInRuns, games } from '../_db/schema.js';
import { WRITE_UP_PLACES } from '../_db/writeUpStore.js';
import { GithubError, JOBS, runUrl, type DispatchOptions, type GithubDeps, type RunState } from '../_lib/github.js';
import { reportError } from '../_lib/sentry.js';
import { ApiError } from './errors.js';
import { writeUpGame } from './writeUps.js';

export interface FillInDeps {
  db: () => Promise<LibSQLDatabase>;
  /** GitHub, or null where the deployment has no token (a preview). */
  github: GithubDeps | null;
  now?: () => number;
}

/** How long a start with no run id yet counts as going, in ms: longer than any request here runs. */
export const CLAIM_MS = 120_000;

/** What the owner is told on a deployment that can't reach GitHub. */
const ONLY_LIVE = 'Searching and checking run only on the live site';

/** A run as the box reads it. */
export interface FillInAnswer {
  /** False where this deployment can't reach GitHub. */
  available: boolean;
  state: RunState | 'none';
  /** Each job the box knows with its state and result line; only once the run has ended. */
  jobs: { name: string; state: RunState; summary: string | null }[];
  /** The run on github.com, when there is one. */
  url: string | null;
}

const UNAVAILABLE: FillInAnswer = { available: false, state: 'none', jobs: [], url: null };
const NONE: FillInAnswer = { available: true, state: 'none', jobs: [], url: null };
const STARTING: FillInAnswer = { available: true, state: 'running', jobs: [], url: null };

type Row = typeof fillInRuns.$inferSelect;

/** The owner's words for GitHub failing, by what it said. */
function githubTrouble(err: unknown, doing: string): ApiError {
  const status = err instanceof GithubError ? err.status : null;
  const why =
    status === 401 || status === 403
      ? "GitHub refused the site's token: it may have expired, or lack access to Actions."
      : status === 404
        ? "GitHub can't find the fill-in workflow on main."
        : "GitHub didn't answer properly.";
  return new ApiError(502, `${doing} ${why}`, { code: 'GITHUB_UNAVAILABLE' }, err);
}

/** Where the run `row` names stands: its state, and once it has ended each known job's result. */
async function readRun(github: GithubDeps, row: Row, now: number): Promise<FillInAnswer> {
  // A claim, the start in flight: going, until it is old enough to be dead.
  if (row.runId === null) return now - row.startedAt < CLAIM_MS ? STARTING : NONE;
  try {
    const run = await github.run(row.runId);
    if (run === null) return NONE;
    const url = runUrl(run.id);
    if (run.state === 'running') return { available: true, state: 'running', jobs: [], url };
    const listed = await github.jobs(run.id);
    const jobs = JOBS.flatMap(({ job, key }) => {
      const found = listed.find((j) => j.name === job);
      return found ? [{ name: key, state: found.state, summary: found.summary }] : [];
    });
    return { available: true, state: run.state, jobs, url };
  } catch (err) {
    throw githubTrouble(err, "Couldn't check the run.");
  }
}

const rowOf = async (db: LibSQLDatabase, id: string) =>
  (await db.select().from(fillInRuns).where(eq(fillInRuns.gameId, id)))[0];

/** Where the game's latest fill-in run stands (see the header). */
export async function fillInRun(deps: FillInDeps, id: unknown): Promise<FillInAnswer> {
  if (!deps.github) return UNAVAILABLE;
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const row = await rowOf(db, game.id);
  return row ? readRun(deps.github, row, (deps.now ?? Date.now)()) : NONE;
}

/** Whether the game is still listed (not removed), as a statement's own condition. */
const inCollection = (id: string) =>
  sql`EXISTS (SELECT 1 FROM ${games} WHERE ${games.id} = ${id} AND ${games.status} IN ('wanted', 'owned', 'arriving'))`;

/** Claims the game's row, as it was read (`row`, none for no row): true if this call won it. */
async function claim(db: LibSQLDatabase, id: string, row: Row | undefined, now: number): Promise<boolean> {
  if (!row) {
    const inserted = await db
      .insert(fillInRuns)
      .select(
        db
          .select({
            gameId: games.id,
            runId: sql<number | null>`NULL`.as('run_id'),
            startedAt: sql<number>`${now}`.as('started_at'),
          })
          .from(games)
          .where(and(eq(games.id, id), inArray(games.status, [...WRITE_UP_PLACES]))),
      )
      .onConflictDoNothing()
      .returning({ gameId: fillInRuns.gameId });
    return inserted.length > 0;
  }
  const won = await db
    .update(fillInRuns)
    .set({ runId: null, startedAt: now })
    .where(
      and(
        eq(fillInRuns.gameId, id),
        eq(fillInRuns.startedAt, row.startedAt),
        row.runId === null ? isNull(fillInRuns.runId) : eq(fillInRuns.runId, row.runId),
        inCollection(id),
      ),
    )
    .returning({ gameId: fillInRuns.gameId });
  return won.length > 0;
}

/** Puts a claim back as it was before it: the earlier row, or none. */
async function release(db: LibSQLDatabase, id: string, before: Row | undefined, claimedAt: number) {
  const mine = and(eq(fillInRuns.gameId, id), eq(fillInRuns.startedAt, claimedAt), isNull(fillInRuns.runId));
  if (before) await db.update(fillInRuns).set({ runId: before.runId, startedAt: before.startedAt }).where(mine);
  else await db.delete(fillInRuns).where(mine);
}

/** Starts the game's fill-in run, or answers the one already going (see the header). With `toolsOnly`, only its tools job (Suggest more). */
export const startFillIn = (deps: FillInDeps, id: unknown, toolsOnly = false): Promise<FillInAnswer> =>
  start(deps, id, toolsOnly ? { toolsOnly } : {});

/**
 * Closes the game's review: forgets its latest run, if none is going, so
 * the review it left isn't read again. Answers that no run is left.
 */
export async function forget(deps: FillInDeps, id: string): Promise<FillInAnswer> {
  const { github } = deps;
  if (!github) throw new ApiError(503, ONLY_LIVE, { code: 'NOT_AVAILABLE' });
  const db = await deps.db();
  const row = await rowOf(db, id);
  if (row) {
    if ((await readRun(github, row, (deps.now ?? Date.now)())).state === 'running') {
      throw new ApiError(409, 'A run for this game is still going: look again', { code: 'GAME_MOVED' });
    }
    await db.delete(fillInRuns).where(and(eq(fillInRuns.gameId, id), eq(fillInRuns.startedAt, row.startedAt)));
  }
  return NONE;
}

/**
 * Starts the part of the run `options` names for the game (the search by
 * default; the publish after Approve, naming the run whose review it
 * settles; or only the tools job),
 * under the same claim as the Fill in button's: one run per game at a time.
 * The earlier run's id is read from the game's own row, never taken from the
 * caller.
 */
export async function start(deps: FillInDeps, id: unknown, options: DispatchOptions): Promise<FillInAnswer> {
  const { github } = deps;
  if (!github) throw new ApiError(503, ONLY_LIVE, { code: 'NOT_AVAILABLE' });
  const db = await deps.db();
  const now = deps.now ?? Date.now;
  const game = await writeUpGame(db, id);

  const before = await rowOf(db, game.id);
  if (before) {
    const going = await readRun(github, before, now());
    if (going.state === 'running') return going;
  }
  const claimedAt = now();
  if (!(await claim(db, game.id, before, claimedAt))) {
    // Another tap won the claim, or the game moved: say which.
    const current = await writeUpGame(db, game.id);
    const winner = await rowOf(db, current.id);
    const answer = winner ? await readRun(github, winner, now()) : NONE;
    if (answer.state === 'running') return answer;
    throw new ApiError(409, `${game.name} was just started or moved: look again`, { code: 'GAME_MOVED' });
  }

  let runId: number;
  try {
    runId = await github.dispatch(game.id, options);
  } catch (err) {
    if (err instanceof GithubError && err.maybeStarted) {
      throw new ApiError(
        502,
        `The run for ${game.name} may have started: check GitHub's Actions tab before starting another.`,
        { code: 'DISPATCH_UNCERTAIN' },
        err,
      );
    }
    await release(db, game.id, before, claimedAt);
    const trouble = githubTrouble(err, `Couldn't start the run for ${game.name}.`);
    throw new ApiError(502, trouble.message, { code: 'DISPATCH_FAILED' }, err);
  }
  const stored = await db
    .update(fillInRuns)
    .set({ runId })
    .where(and(eq(fillInRuns.gameId, game.id), eq(fillInRuns.startedAt, claimedAt), isNull(fillInRuns.runId)))
    .returning({ gameId: fillInRuns.gameId });
  if (stored.length === 0) {
    // The game was removed (its row went with it) while the run started: no one wants it.
    await github.cancel(runId).catch((err: unknown) =>
      reportError(
        'startFillIn: cancelling a run for a removed game failed',
        new Error(`${game.name} (${game.id}) was removed as its run ${runUrl(runId)} started: cancel it in GitHub`, {
          cause: err,
        }),
      ),
    );
    throw new ApiError(409, `${game.name} was moved or removed just now`, { code: 'GAME_MOVED' });
  }
  return { available: true, state: 'running', jobs: [], url: runUrl(runId) };
}
