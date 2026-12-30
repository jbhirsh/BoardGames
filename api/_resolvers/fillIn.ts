// The owner's Find, Approve and Suggest more (#391, #456, #503): startFillIn and fillInRun.
// The run works here after the answer (`defer`), state in `fill_in_runs`, read on open, never
// polled. `running` past RUN_MS is dead.
//
// One run per game, by a conditional claim; a second tap answers the winner's. A run writes only
// to its `startedAt` claim, else (game removed) deletes its PDF.

import { and, eq, inArray, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { fillInRuns, games } from '../_db/schema.js';
import { WRITE_UP_PLACES } from '../_db/writeUpStore.js';
import type { BlobBase } from '../_lib/blobFiles.js';
import { reportError } from '../_lib/sentry.js';
import type { JobResult, WorkResult } from '../_lib/fillInWork.js';
import { ApiError } from './errors.js';
import { writeUpGame } from './writeUps.js';

/** Where a run, or one of its jobs, stands. */
type RunState = 'running' | 'succeeded' | 'failed';

/** What the owner's tap asks for: a search (the default), the publish after Approve, or only Suggest more. */
export interface RunOptions {
  part?: 'find' | 'publish';
  toolsOnly?: boolean;
}

/** What the run does, each part answering what it came to (api/_lib/fillInWork.ts); null where this deployment can't. */
export interface FillInWork {
  find: (game: { id: string; name: string }) => Promise<WorkResult>;
  /** Publishes the review `review` (the row's JSON) whose PDF waits at `pdfPath`. */
  publish: (game: { id: string; name: string }, review: string | null, pdfPath: string | null) => Promise<WorkResult>;
  tools: (game: { id: string; name: string }) => Promise<WorkResult>;
  /** Deletes a PDF that waited for a decision; one already gone is no error. */
  dropPdf: (path: string) => Promise<void>;
}

export interface FillInDeps {
  db: () => Promise<LibSQLDatabase>;
  /** The server's own work, or null where the deployment has no key or store (a preview). */
  work: FillInWork | null;
  /** The store's public address, where a review's PDF is read from by the owner's browser; null with no store. */
  blobBase: BlobBase | null;
  /** Keeps the work going after the answer (the request's waitUntil). */
  defer: (work: Promise<void>) => void;
  now?: () => number;
}

/**
 * How long a run counts as going, in ms: the function's longest time
 * (vercel.json's maxDuration, 300 s) and a margin. After it a run that never
 * wrote its end is taken as dead.
 */
export const RUN_MS = 330_000;

/** What the owner is told on a deployment that can't run it. */
const ONLY_LIVE = 'Searching and checking run only on the live site';

/** A run as the box reads it. */
export interface FillInAnswer {
  /** False where this deployment can't do the work: it only runs on the live site. */
  available: boolean;
  state: RunState | 'none';
  /** Each job the box knows with its state and result line; only once the run has ended. */
  jobs: { name: string; state: RunState; summary: string | null }[];
  /** Where the run can be seen: none, as the run is the site's own. */
  url: string | null;
}

const UNAVAILABLE: FillInAnswer = { available: false, state: 'none', jobs: [], url: null };
const NONE: FillInAnswer = { available: true, state: 'none', jobs: [], url: null };
const RUNNING: FillInAnswer = { available: true, state: 'running', jobs: [], url: null };

type Row = typeof fillInRuns.$inferSelect;

/** What a run that never wrote its end says. */
const CUT_OFF = 'The run stopped before it finished: try again';

/** The row's jobs in the box's shape, checked as stored data. */
function jobsOf(text: string | null): FillInAnswer['jobs'] {
  if (text === null) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return (parsed as (Partial<Record<keyof JobResult, unknown>> | null)[]).flatMap((j) =>
      typeof j?.name === 'string' && typeof j.summary === 'string' && (j.state === 'succeeded' || j.state === 'failed')
        ? [{ name: j.name, state: j.state, summary: j.summary }]
        : [],
    );
  } catch {
    return [];
  }
}

/** Where the run `row` names stands. */
function readRun(row: Row, now: number): FillInAnswer {
  // A row from GitHub's time has no status: no run.
  if (row.status === null) return NONE;
  if (row.status === 'running') {
    if (now - row.startedAt < RUN_MS) return RUNNING;
    return { available: true, state: 'failed', jobs: [{ name: 'find', state: 'failed', summary: CUT_OFF }], url: null };
  }
  return { available: true, state: row.status, jobs: jobsOf(row.jobs), url: null };
}

const rowOf = async (db: LibSQLDatabase, id: string) =>
  (await db.select().from(fillInRuns).where(eq(fillInRuns.gameId, id)))[0];

/** Where the game's latest fill-in run stands (see the header). */
export async function fillInRun(deps: FillInDeps, id: unknown): Promise<FillInAnswer> {
  if (!deps.work) return UNAVAILABLE;
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const row = await rowOf(db, game.id);
  return row ? readRun(row, (deps.now ?? Date.now)()) : NONE;
}

/** Whether the game is still listed (not removed), as a statement's own condition. */
const inCollection = (id: string) =>
  sql`EXISTS (SELECT 1 FROM ${games} WHERE ${games.id} = ${id} AND ${games.status} IN ('wanted', 'owned', 'arriving'))`;

/**
 * What a claim sets: running, from `now`, with no result yet. A search or
 * Suggest more forgets the review of an earlier run; a publish keeps the
 * review it settles.
 */
const claimed = (now: number, keepReview: boolean) => ({
  runId: null,
  startedAt: now,
  status: 'running' as const,
  jobs: null,
  ...(keepReview ? {} : { review: null, pdfPath: null }),
});

/** Claims the game's row, as it was read (`row`, none for no row): true if this call won it. */
async function claim(
  db: LibSQLDatabase,
  id: string,
  row: Row | undefined,
  now: number,
  keepReview: boolean,
): Promise<boolean> {
  if (!row) {
    const inserted = await db
      .insert(fillInRuns)
      .select(
        db
          .select({
            gameId: games.id,
            runId: sql<number | null>`NULL`.as('run_id'),
            startedAt: sql<number>`${now}`.as('started_at'),
            status: sql<string>`'running'`.as('status'),
            jobs: sql<string | null>`NULL`.as('jobs'),
            review: sql<string | null>`NULL`.as('review'),
            pdfPath: sql<string | null>`NULL`.as('pdf_path'),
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
    .set(claimed(now, keepReview))
    .where(and(eq(fillInRuns.gameId, id), eq(fillInRuns.startedAt, row.startedAt), inCollection(id)))
    .returning({ gameId: fillInRuns.gameId });
  return won.length > 0;
}

/** Starts the game's fill-in run, or answers the one already going (see the header). With `toolsOnly`, only Suggest more. */
export const startFillIn = (deps: FillInDeps, id: unknown, toolsOnly = false): Promise<FillInAnswer> =>
  start(deps, id, toolsOnly ? { toolsOnly } : {});

/** Deletes a waiting PDF, never throwing; a failure is reported by name. */
async function dropPdf(work: FillInWork, path: string | null): Promise<void> {
  if (path === null) return;
  await work
    .dropPdf(path)
    .catch((err: unknown) =>
      reportError('fill-in: deleting a review PDF failed', new Error(`${path} stayed in the store`, { cause: err })),
    );
}

/** Forgets the latest run (if none is going) so its review isn't reread, deletes its PDF and answers no run. */
export async function forget(deps: FillInDeps, id: string): Promise<FillInAnswer> {
  const { work } = deps;
  if (!work) throw new ApiError(503, ONLY_LIVE, { code: 'NOT_AVAILABLE' });
  const db = await deps.db();
  const row = await rowOf(db, id);
  if (row) {
    if (readRun(row, (deps.now ?? Date.now)()).state === 'running') {
      throw new ApiError(409, 'A run for this game is still going: look again', { code: 'GAME_MOVED' });
    }
    const gone = await db
      .delete(fillInRuns)
      .where(and(eq(fillInRuns.gameId, id), eq(fillInRuns.startedAt, row.startedAt)))
      .returning({ gameId: fillInRuns.gameId });
    if (gone.length > 0) await dropPdf(work, row.pdfPath);
  }
  return NONE;
}

/** What a run that threw says: no detail, which is reported to Sentry. */
const failedJobs = (options: RunOptions): JobResult[] => [
  {
    name: options.toolsOnly ? 'tools' : options.part === 'publish' ? 'publish' : 'find',
    state: 'failed',
    summary: 'The run failed before it could finish: try again',
  },
];

/** Does the work and writes its end, under the claim `claimedAt`. Never throws. */
async function runWork(
  deps: FillInDeps,
  work: FillInWork,
  game: { id: string; name: string },
  options: RunOptions,
  { before, claimedAt }: { before: Row | undefined; claimedAt: number },
): Promise<void> {
  let result: WorkResult;
  try {
    result = options.toolsOnly
      ? await work.tools(game)
      : options.part === 'publish'
        ? await work.publish(game, before?.review ?? null, before?.pdfPath ?? null)
        : await work.find(game);
  } catch (err) {
    await reportError(`fill-in: the run for ${game.name} (${game.id}) failed`, err);
    result = { jobs: failedJobs(options) };
  }
  try {
    const db = await deps.db();
    const ended = result.jobs.some((j) => j.state === 'failed') ? 'failed' : 'succeeded';
    // A publish settles the review: published, it's done; refused, the box asks for a new search.
    const settled = options.part === 'publish' && !options.toolsOnly;
    const mine = and(
      eq(fillInRuns.gameId, game.id),
      eq(fillInRuns.startedAt, claimedAt),
      eq(fillInRuns.status, 'running'),
    );
    const kept = result.review ? JSON.stringify(result.review) : null;
    const stored = await db
      .update(fillInRuns)
      .set({
        status: ended,
        jobs: JSON.stringify(result.jobs),
        ...(options.part === 'publish' || options.toolsOnly
          ? { review: null, pdfPath: null }
          : { review: kept, pdfPath: result.pdfPath ?? null }),
      })
      .where(mine)
      .returning({ gameId: fillInRuns.gameId });
    // The game was removed (its row went with it) or its run closed meanwhile: nothing waits for the PDF.
    if (stored.length === 0) await dropPdf(work, result.pdfPath ?? null);
    else if (settled) await dropPdf(work, before?.pdfPath ?? null);
  } catch (err) {
    await reportError(`fill-in: writing the end of the run for ${game.name} (${game.id}) failed`, err);
    await dropPdf(work, result.pdfPath ?? null);
  }
}

/**
 * Starts the part `options` names (search, publish after Approve, or Suggest more) under the one-run
 * claim. The review comes from the game's row, never the caller.
 */
export async function start(deps: FillInDeps, id: unknown, options: RunOptions): Promise<FillInAnswer> {
  const { work } = deps;
  if (!work) throw new ApiError(503, ONLY_LIVE, { code: 'NOT_AVAILABLE' });
  const db = await deps.db();
  const now = deps.now ?? Date.now;
  const game = await writeUpGame(db, id);

  const before = await rowOf(db, game.id);
  if (before && readRun(before, now()).state === 'running') return RUNNING;
  const claimedAt = now();
  const publishing = options.part === 'publish' && !options.toolsOnly;
  if (!(await claim(db, game.id, before, claimedAt, publishing))) {
    // Another tap won the claim, or the game moved: say which.
    const current = await writeUpGame(db, game.id);
    const winner = await rowOf(db, current.id);
    if (winner && readRun(winner, now()).state === 'running') return RUNNING;
    throw new ApiError(409, `${game.name} was just started or moved: look again`, { code: 'GAME_MOVED' });
  }
  // A new search or tools run takes the place of the review before it, whose PDF is no use now.
  if (!publishing) await dropPdf(work, before?.pdfPath ?? null);
  deps.defer(runWork(deps, work, { id: game.id, name: game.name }, options, { before, claimedAt }));
  return RUNNING;
}
