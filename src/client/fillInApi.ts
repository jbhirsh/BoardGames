// The owner's Fill in button (#391), through client/graphql.ts: a game's
// fill-in run read as the game is opened, and one started. Each is a JSON POST
// the API keeps to the owner. Like writeUpApi.ts, every failure resolves to
// the API's own message and code, never a throw into React.

import {
  ApproveRulebookDocument,
  FillInRunDocument,
  RulebookReviewDocument,
  StartFillInDocument,
  TurnDownRulebookDocument,
} from '../gql/graphql';
import type { FillInState, RunFragment } from '../gql/graphql';
import { request } from './graphql';
import { failed, type WriteUpResult } from './writeUpApi';

/** Where a run, or one of its jobs, stands; `none` is no run, or one GitHub no longer has. */
type RunState = 'none' | 'running' | 'succeeded' | 'failed';

/** One job of a run: the part it does (`write-up`), where it stands and its result in one line, once it got that far. */
interface RunJob {
  name: string;
  state: RunState;
  summary: string | null;
}

/** A game's latest fill-in run as the box shows it. */
export interface FillInRun {
  /** False where this deployment can't reach GitHub (a preview): the run only runs on the live site. */
  available: boolean;
  state: RunState;
  jobs: RunJob[];
  /** The run on github.com, when there is one. */
  url: string | null;
}

const STATES: Record<FillInState, RunState> = {
  NONE: 'none',
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
};

const runOf = (run: RunFragment): FillInRun => ({
  available: run.available,
  state: STATES[run.state],
  url: run.url ?? null,
  jobs: run.jobs.map((job) => ({ name: job.name, state: STATES[job.state], summary: job.summary ?? null })),
});

/** Where the game's latest run stands. */
export async function loadRun(id: string, signal?: AbortSignal): Promise<WriteUpResult<FillInRun>> {
  const result = await request(FillInRunDocument, { id }, signal);
  return result.ok ? { ok: true, data: runOf(result.data.fillInRun) } : failed(result);
}

/** Starts the game's run (only its tools job when `toolsOnly`), or answers the one already going. */
export async function startRun(id: string, toolsOnly = false): Promise<WriteUpResult<FillInRun>> {
  const result = await request(StartFillInDocument, toolsOnly ? { id, toolsOnly } : { id });
  return result.ok ? { ok: true, data: runOf(result.data.startFillIn) } : failed(result);
}

/** A rulebook a run found, for the owner to review before it goes public; none when nothing is waiting. */
export interface RulebookReview {
  /** The PDF's address at its source, to open. */
  url: string;
  host: string;
  publisher: string;
  /** Whose site it came from, in words. */
  sourceWords: string;
  pages: number;
  size: number;
  /** Names this PDF when Approve or Turn down is sent. */
  hash: string;
  checks: { label: string; ok: boolean; note: string }[];
  /** The PDF's first pages, each a data address; the owner turns through them. */
  pictures: string[];
}

/** The rulebook the game's latest run found, or null when none waits. */
export async function loadReview(id: string, signal?: AbortSignal): Promise<WriteUpResult<RulebookReview | null>> {
  const result = await request(RulebookReviewDocument, { id }, signal);
  if (!result.ok) return failed(result);
  const r = result.data.rulebookReview;
  if (!r.waiting || !r.url || !r.host || !r.publisher || !r.sourceWords || r.pictures.length === 0 || !r.hash)
    return { ok: true, data: null };
  return {
    ok: true,
    data: {
      url: r.url,
      host: r.host,
      publisher: r.publisher,
      sourceWords: r.sourceWords,
      pages: r.pages ?? 0,
      size: r.size ?? 0,
      hash: r.hash,
      checks: r.checks,
      pictures: r.pictures,
    },
  };
}

/** Approves the rulebook under review: it is published, and the write-up drafted from it. */
export async function approveRulebook(id: string, hash: string): Promise<WriteUpResult<FillInRun>> {
  const result = await request(ApproveRulebookDocument, { id, hash });
  return result.ok ? { ok: true, data: runOf(result.data.approveRulebook) } : failed(result);
}

/** Turns the rulebook under review down: the write-up is drafted from the description alone. */
export async function turnDownRulebook(id: string, hash: string): Promise<WriteUpResult<FillInRun>> {
  const result = await request(TurnDownRulebookDocument, { id, hash });
  return result.ok ? { ok: true, data: runOf(result.data.turnDownRulebook) } : failed(result);
}
