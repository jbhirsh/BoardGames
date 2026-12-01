// How the site reaches GitHub (#391): it starts the fill-in workflow
// (.github/workflows/fill-in.yml) for a game, cancels a run, and reads where
// a run stands, through GitHub's REST API, with one fine-grained token,
// GITHUB_DISPATCH_TOKEN (this repository only; Actions: read and write, and
// nothing else: GitHub's fine-grained tokens have no Checks permission, so
// the site never reads a check run). It is the only GitHub credential the
// site holds: the run's own work is done by the workflow's token, which
// never leaves GitHub.
// api/_api.ts reads the token and hands it to githubClient(), each call a
// traced phase; this module imports no Sentry (the workflow's script loads it
// too, under plain Node, so it imports nothing of the app's own either).
//
//   - dispatch() asks for `return_run_details`, which makes GitHub answer 200
//     with the new run's id (`workflow_run_id`) rather than 204 with none;
//     the shape of every request and answer is written once, here;
//   - GitHub's answers are outside input: each is parsed where it comes in
//     (parseRun, parseJobs, parseDispatch), never trusted, and
//     one that isn't the shape the API documents fails as a GithubError, not
//     as a wrong state shown to the owner;
//   - a run's state is `running` (queued, waiting or in progress),
//     `succeeded` or `failed` (every conclusion but success, a cancelled or
//     timed-out run included); a run GitHub no longer has (deleted, or older
//     than its retention) is null;
//   - the result line of each job is the name of its last step, "Result: …"
//     (RESULT_PREFIX), which the workflow writes from the script's output:
//     a step's name is worked out as the step starts, from the steps before
//     it, and the jobs endpoint (Actions: read) lists every step's name. The
//     run is the one the dispatch answered with, so no listing of runs is
//     read and no run is matched by guesswork.
//
// A call never retries and never waits: a dispatch repeated would start a
// second run, and the owner can tap again. Each has a request timeout, which
// only ends a hang.

import { z } from 'zod';

/** The repository the workflow lives in. */
const REPO = 'jbhirsh/BoardGames';
/** The workflow the Fill in button starts. */
const WORKFLOW = 'fill-in.yml';
/** The branch it runs from: the workflow's code is main's, as every production run's is. */
const REF = 'main';
/** How long one request may take; only ends a hang. */
const GITHUB_TIMEOUT_MS = 8000;

/** Where a run, or one of its jobs, stands. */
export type RunState = 'running' | 'succeeded' | 'failed';

/**
 * A job of the workflow that ends with a result step, by the job's name
 * (`jobs.<id>.name`): the part of the fill-in the box shows a result line
 * for, under `key`. Each PR that adds a job adds a row.
 */
export const JOBS = [
  { job: 'find the rulebook', key: 'find' },
  { job: 'preview the rulebook', key: 'preview' },
  { job: 'publish the rulebook', key: 'publish' },
  { job: 'draft the write-up', key: 'write-up' },
  { job: 'suggest tool ideas', key: 'tools' },
] as const;

/** The part of the run to do (fill-in.yml's `part` input): the search and preview, the publish after Approve, or the draft alone (after Turn down, or on its own). */
export type Part = 'find' | 'publish' | 'draft';

/** What a dispatch asks for beyond the game: the part (find by default) and, for publish and draft, the earlier run whose preview artifact it settles; or only the tools job (Suggest more). */
export interface DispatchOptions {
  part?: Part;
  reviewRun?: number;
  toolsOnly?: boolean;
}

/** The name of the artifact the preview job uploads: the review's JSON and its first page (small, which the site reads). */
export const REVIEW_ARTIFACT = 'rulebook-review';

/** Where a run is on github.com, for the owner to open. */
export const runUrl = (runId: number) => `https://github.com/${REPO}/actions/runs/${runId}`;

/** What the name of a job's result step starts with; the rest is the result line. */
export const RESULT_PREFIX = 'Result: ';

/** A run as the box reads it: its id and its state. */
export interface RunInfo {
  id: number;
  state: RunState;
}

/** One job of a run: its name, where it stands and its result line, if its result step ran; a skipped job isn't listed. */
export interface JobInfo {
  name: string;
  state: RunState;
  summary: string | null;
}

/** What the site does with GitHub; githubClient() is the real one, a fake in the tests. */
export interface GithubDeps {
  /** Starts the workflow for the game, for the part and review run asked (or only its tools job), and answers the new run's id. */
  dispatch: (game: string, options?: DispatchOptions) => Promise<number>;
  /** Cancels a run; one already over or gone is fine. */
  cancel: (runId: number) => Promise<void>;
  /** The run's state, or null when GitHub doesn't have it. */
  run: (runId: number) => Promise<RunInfo | null>;
  /** The run's jobs. */
  jobs: (runId: number) => Promise<JobInfo[]>;
  /** The bytes of the run's rulebook review artifact (a zip), or null when it has none, or it has expired. */
  reviewZip: (runId: number) => Promise<Uint8Array | null>;
}

/**
 * GitHub failing, or answering something other than what its API documents.
 * `status` is the HTTP status when there was an answer: 401 (the token has
 * expired or been revoked), 403 or 404 (it lacks a permission, or the
 * workflow isn't on main yet), 422, 5xx; null when there was none, or it
 * wasn't one. `maybeStarted` is true when a POST may have been accepted
 * all the same (the request went out and its answer never came, or came as
 * a 2xx that isn't what the API documents), so a caller must not take it
 * for a refusal and try again; false when GitHub refused it, or it never
 * left.
 */
export class GithubError extends Error {
  readonly status: number | null;
  readonly maybeStarted: boolean;
  constructor(message: string, status: number | null, options?: { cause?: unknown; maybeStarted?: boolean }) {
    super(message, options);
    this.name = 'GithubError';
    this.status = status;
    this.maybeStarted = options?.maybeStarted ?? false;
  }
}

const RUN_ACTIVE = new Set(['queued', 'in_progress', 'waiting', 'requested', 'pending']);

/** A state from GitHub's status and conclusion; 'skipped' for a job that never ran. */
export function stateOf(status: string, conclusion: string | null): RunState | 'skipped' | null {
  if (RUN_ACTIVE.has(status)) return 'running';
  if (status !== 'completed') return null;
  if (conclusion === 'success') return 'succeeded';
  if (conclusion === 'skipped') return 'skipped';
  return conclusion === null ? null : 'failed';
}

const runShape = z.object({
  id: z.number().int().positive(),
  status: z.string(),
  conclusion: z.string().nullable(),
});
const jobsShape = z.object({
  jobs: z.array(
    z.object({
      name: z.string(),
      status: z.string(),
      conclusion: z.string().nullable(),
      steps: z.array(z.object({ name: z.string() })).optional(),
    }),
  ),
});
const artifactsShape = z.object({
  artifacts: z.array(
    z.object({ id: z.number().int().positive(), name: z.string(), expired: z.boolean(), size_in_bytes: z.number() }),
  ),
});
/** The largest review artifact read: a JSON and one picture, never a PDF. */
export const REVIEW_ZIP_MAX = 4 * 1024 * 1024;
const dispatchShape = z.object({ workflow_run_id: z.number().int().positive() });

/** A run read from GitHub's answer, or null when it isn't one a state can be read from. Never throws. */
export function parseRun(body: unknown): RunInfo | null {
  const shaped = runShape.safeParse(body);
  if (!shaped.success) return null;
  const state = stateOf(shaped.data.status, shaped.data.conclusion);
  return state === null || state === 'skipped' ? null : { id: shaped.data.id, state };
}

/** A run's jobs read from GitHub's answer (a skipped one dropped), or null when it isn't a list of jobs. Never throws. */
export function parseJobs(body: unknown): JobInfo[] | null {
  const shaped = jobsShape.safeParse(body);
  if (!shaped.success) return null;
  return shaped.data.jobs.flatMap(({ name, status, conclusion, steps = [] }) => {
    const state = stateOf(status, conclusion);
    if (state === null || state === 'skipped') return [];
    // A name still holding `${{` is an expression GitHub didn't evaluate: no result.
    const result = steps.find((step) => step.name.startsWith(RESULT_PREFIX) && !step.name.includes('${{'));
    return [{ name, state, summary: result ? oneLine(result.name.slice(RESULT_PREFIX.length)) : null }];
  });
}

/** The longest result line kept. */
export const SUMMARY_MAX = 200;

/** A result line as the box shows it: the first line of the text, its spaces tidied, cut to SUMMARY_MAX; null if blank. */
export function oneLine(text: string | null): string | null {
  const line = (text ?? '').split(/\r\n|\r|\n/).find((l) => l.trim() !== '');
  const tidy = line?.replace(/\s+/g, ' ').trim() ?? '';
  return tidy === '' ? null : tidy.slice(0, SUMMARY_MAX).trimEnd();
}

/** The id of the run a dispatch started, or null when GitHub's answer doesn't carry one. Never throws. */
export function parseDispatch(body: unknown): number | null {
  const shaped = dispatchShape.safeParse(body);
  return shaped.success ? shaped.data.workflow_run_id : null;
}

/** Whether `id` can name a run: a positive whole number, as every id in a path is written. */
const validRun = (id: number) => Number.isSafeInteger(id) && id > 0;

const API = 'https://api.github.com';

/** The headers of a request: the token, the media type and the API version GitHub documents. */
const headersOf = (token: string): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'Content-Type': 'application/json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'board-games-site',
});

interface Reply {
  status: number;
  body: unknown;
}

/**
 * One request, answered with its status and its JSON body (undefined when
 * there is none). A status in `accept` is answered; any other not-ok status,
 * a failed request or a body that isn't JSON throws a GithubError.
 */
async function call(
  fetchFn: typeof fetch,
  token: string,
  method: 'GET' | 'POST',
  path: string,
  options: { body?: unknown; accept?: readonly number[]; timeoutMs: number },
): Promise<Reply> {
  let res: Response;
  try {
    res = await fetchFn(`${API}${path}`, {
      method,
      headers: headersOf(token),
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (cause) {
    throw new GithubError(`GitHub did not answer ${method} ${path}`, null, { cause, maybeStarted: method === 'POST' });
  }
  if (!res.ok && !options.accept?.includes(res.status)) {
    throw new GithubError(`GitHub answered ${res.status} to ${method} ${path}`, res.status);
  }
  const text = await res.text().catch(() => '');
  if (text === '') return { status: res.status, body: undefined };
  try {
    return { status: res.status, body: JSON.parse(text) as unknown };
  } catch (cause) {
    throw new GithubError(`GitHub's answer to ${method} ${path} was not JSON`, res.status, {
      cause,
      maybeStarted: method === 'POST',
    });
  }
}

const unexpected = (what: string, status: number, maybeStarted = false) =>
  new GithubError(`GitHub's answer for ${what} was not what its API documents`, status, { maybeStarted });

/** The real thing, on `token` (a fine-grained token for this repository), through `fetchFn`. */
export function githubClient(token: string, fetchFn: typeof fetch, timeoutMs = GITHUB_TIMEOUT_MS): GithubDeps {
  const repo = `/repos/${REPO}`;
  return {
    async dispatch(game, { part = 'find', reviewRun, toolsOnly = false }: DispatchOptions = {}) {
      if (reviewRun !== undefined && !validRun(reviewRun))
        throw new GithubError(`${reviewRun} is not a run's id`, null);
      const inputs = toolsOnly
        ? { game, tools_only: 'true' }
        : { game, part, review_run: reviewRun === undefined ? '' : String(reviewRun) };
      const { status, body } = await call(fetchFn, token, 'POST', `${repo}/actions/workflows/${WORKFLOW}/dispatches`, {
        body: { ref: REF, inputs, return_run_details: true },
        timeoutMs,
      });
      const id = parseDispatch(body);
      if (id === null) throw unexpected('a dispatch (no run id)', status, true);
      return id;
    },

    async cancel(runId) {
      if (!validRun(runId)) throw new GithubError(`${runId} is not a run's id`, null);
      // 404: gone already. 409: over already, so nothing to cancel.
      await call(fetchFn, token, 'POST', `${repo}/actions/runs/${runId}/cancel`, {
        accept: [404, 409],
        timeoutMs,
      });
    },

    async run(runId) {
      if (!validRun(runId)) throw new GithubError(`${runId} is not a run's id`, null);
      const { status, body } = await call(fetchFn, token, 'GET', `${repo}/actions/runs/${runId}`, {
        accept: [404],
        timeoutMs,
      });
      if (status === 404) return null;
      const run = parseRun(body);
      if (run === null) throw unexpected(`run ${runId}`, status);
      return run;
    },

    async jobs(runId) {
      if (!validRun(runId)) throw new GithubError(`${runId} is not a run's id`, null);
      const { status, body } = await call(fetchFn, token, 'GET', `${repo}/actions/runs/${runId}/jobs?per_page=100`, {
        timeoutMs,
      });
      const jobs = parseJobs(body);
      if (jobs === null) throw unexpected(`run ${runId}'s jobs`, status);
      return jobs;
    },

    async reviewZip(runId) {
      if (!validRun(runId)) throw new GithubError(`${runId} is not a run's id`, null);
      const { status, body } = await call(
        fetchFn,
        token,
        'GET',
        `${repo}/actions/runs/${runId}/artifacts?name=${REVIEW_ARTIFACT}&per_page=10`,
        { timeoutMs },
      );
      const listed = artifactsShape.safeParse(body);
      if (!listed.success) throw unexpected(`run ${runId}'s artifacts`, status);
      const found = listed.data.artifacts.find((a) => a.name === REVIEW_ARTIFACT && !a.expired);
      if (found === undefined) return null;
      if (found.size_in_bytes > REVIEW_ZIP_MAX) throw unexpected(`run ${runId}'s review (too large)`, 200);
      // The answer is a redirect to a short-lived address; fetch follows it, without the token.
      let res: Response;
      try {
        res = await fetchFn(`${API}${repo}/actions/artifacts/${found.id}/zip`, {
          headers: headersOf(token),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (cause) {
        throw new GithubError(`GitHub did not answer the review's download`, null, { cause });
      }
      if (res.status === 404 || res.status === 410) return null;
      if (!res.ok) throw new GithubError(`GitHub answered ${res.status} to the review's download`, res.status);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > REVIEW_ZIP_MAX) throw unexpected(`run ${runId}'s review (too large)`, 200);
      return bytes;
    },
  };
}
