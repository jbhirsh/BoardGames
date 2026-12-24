// Decides whether the answer-quality eval (eval.yml) should grade, so it costs usage or money
// only when AI code changed. Prints `run=true|false` for $GITHUB_OUTPUT and a reason to stderr.
//
//   node eval-should-grade.mjs <ai-path>...
//
// Reads from the environment:
// - GITHUB_EVENT_NAME, ACTION (the pull_request action), DRAFT, BASE_REF, HEAD_REF;
// - PR_NUMBER, AFTER (the PR head), WORKFLOW_FILE, GITHUB_RUN_ID, GITHUB_API_URL;
// - GITHUB_REPOSITORY, GITHUB_TOKEN;
// - CI_TOOLS, a jbhirsh/ci checkout for its comment-only check.
// `decide` holds the rules.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * @typedef {{ passed: boolean, prChanges: string | null, sameCode?: boolean }} Last
 * `prChanges` is null if the commit is gone. `sameCode`: only comments changed since.
 */
/**
 * @param {{ event: string, action?: string, draft?: boolean, prChanges: string,
 *   last?: Last | null }} input prChanges is the AI diff at head.
 * @returns {{ grade: boolean, reason: string, stale?: boolean }}
 */
export function decide({ event, action, draft, prChanges, last }) {
  // A manual run naming `evals` grades only those, so one retry is cheaper.
  if (event !== 'pull_request') return { grade: true, reason: `${event}: always grades` };
  if (draft) return { grade: false, reason: 'draft: grades once marked ready' };
  if (prChanges === '') return { grade: false, reason: 'the PR changes no AI code' };
  if (action !== 'synchronize') return { grade: true, reason: `${action}: the PR changes AI code` };
  if (!last) return { grade: true, reason: 'push: no earlier finished run to compare with' };
  if (last.prChanges == null) {
    return { grade: true, reason: 'push: the last run’s head is gone, so the PR is graded as a whole' };
  }
  if (!last.sameCode && prChanges !== last.prChanges)
    return { grade: true, reason: 'push: changed the AI code since the last run' };
  // Unchanged pushes aren't regraded; `stale` keeps a failed check red.
  return last.passed
    ? { grade: false, reason: 'push: the AI code is unchanged since the last run, which passed' }
    : {
        grade: false,
        stale: true,
        reason:
          'push: the AI code is unchanged since the last run, which did not pass. It is not graded again (it spends plan usage, or money past the limit): run Rules Assistant Eval by hand to try again',
      };
}

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    // A --binary diff of a large edit can run past the 1 MiB default.
    maxBuffer: 512 * 1024 * 1024,
  });
}

function exists(cwd, sha) {
  try {
    git(cwd, 'cat-file', '-e', `${sha}^{commit}`);
    return true;
  } catch {
    return false;
  }
}

/** The AI files changed between two commits, less those whose comments alone changed. */
function changedFiles(cwd, from, to, paths, commentsOnly) {
  return git(cwd, 'diff', '--name-only', '--no-renames', '-z', from, to, '--', ...paths)
    .split('\0')
    .filter((file) => file && !commentsOnly?.(cwd, from, to, file));
}

// The PR's AI changes at `sha`, from the merge base, less comment-only files. Omits context
// (-U0), hunk line numbers and `index` lines, so a moved base changes nothing. --binary shows
// binary edits.
export function prChangesAt(cwd, sha, baseRef, paths, commentsOnly) {
  const base = git(cwd, 'merge-base', `origin/${baseRef}`, sha).trim();
  const files = changedFiles(cwd, base, sha, paths, commentsOnly);
  if (files.length === 0) return '';
  return git(cwd, 'diff', '--no-color', '--binary', '-U0', base, sha, '--', ...files)
    .split('\n')
    .filter((line) => !line.startsWith('index '))
    .map((line) => (line.startsWith('@@') ? line.replace(/^@@ [^@]* @@/, '@@') : line))
    .join('\n');
}

/**
 * This workflow's last finished run on the PR's branch, other than this one, as
 * `{ sha, passed }`, or null. Manual runs count: that's how a failed eval is retried. Throws
 * if GitHub can't be read; the caller grades.
 */
export async function lastRun({ api, repo, token, workflow, branch, pr, runId }, fetchImpl = fetch) {
  const url =
    `${api}/repos/${repo}/actions/workflows/${encodeURIComponent(workflow)}/runs` +
    `?branch=${encodeURIComponent(branch)}&per_page=50`;
  const r = await fetchImpl(url, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' },
  });
  if (!r.ok) throw new Error(`runs: HTTP ${r.status}`);
  const { workflow_runs: runs = [] } = await r.json();
  // Newest first. A fork's run has no pull_requests. An earlier PR on a reused branch name is
  // left out.
  // A head with no run (merge conflict, skip-ci) is passed over, so comparison is with a checked head.
  const run = runs.find(
    (x) =>
      String(x.id) !== String(runId) &&
      x.status === 'completed' &&
      (x.pull_requests?.length ? x.pull_requests.some((p) => String(p.number) === String(pr)) : true),
  );
  return run ? { sha: run.head_sha, passed: run.conclusion === 'success' } : null;
}

/** Whether a manual run's `evals` input (blank or "all" for every one) names this eval. */
function asked(evals, name) {
  const wanted = (evals ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return wanted.length === 0 || wanted.includes('all') || wanted.includes(name);
}

/**
 * Reads context from `env`, the repo at `cwd` and, on a push, the last finished run. If either
 * read fails, it grades rather than block the check or skip blind.
 */
export async function evaluate(env, paths, cwd, findLastRun = lastRun, commentsOnly = null) {
  const { GITHUB_EVENT_NAME: event, ACTION: action, DRAFT, BASE_REF, AFTER } = env;
  if (event === 'workflow_dispatch' && !asked(env.EVALS, env.EVAL_NAME)) {
    return { grade: false, reason: `a manual run that did not ask for the ${env.EVAL_NAME} eval` };
  }
  if (event !== 'pull_request' || DRAFT === 'true') {
    return decide({ event, action, draft: DRAFT === 'true', prChanges: '' });
  }
  try {
    const prChanges = prChangesAt(cwd, AFTER, BASE_REF, paths, commentsOnly);
    if (prChanges === '' || action !== 'synchronize') {
      return decide({ event, action, draft: false, prChanges });
    }
    const found = await findLastRun({
      api: env.GITHUB_API_URL ?? 'https://api.github.com',
      repo: env.GITHUB_REPOSITORY,
      token: env.GITHUB_TOKEN,
      workflow: env.WORKFLOW_FILE,
      branch: env.HEAD_REF,
      pr: env.PR_NUMBER,
      runId: env.GITHUB_RUN_ID,
    });
    let last = null;
    if (found) {
      // A force-pushed-over head may only be fetchable by its SHA.
      if (!exists(cwd, found.sha)) {
        try {
          git(cwd, 'fetch', '--no-tags', '--quiet', 'origin', found.sha);
        } catch {
          // Gone: decide() grades the PR as a whole.
        }
      }
      const there = exists(cwd, found.sha);
      last = {
        passed: found.passed,
        prChanges: there ? prChangesAt(cwd, found.sha, BASE_REF, paths, commentsOnly) : null,
        sameCode: there && changedFiles(cwd, found.sha, AFTER, paths, commentsOnly).length === 0,
      };
    }
    return decide({ event, action, draft: false, prChanges, last });
  } catch {
    return { grade: true, reason: 'the PR or its earlier runs could not be read, so it is graded' };
  }
}

/**
 * jbhirsh/ci's comment-only check, from the checkout at `tools`, or null when it can't load. Then
 * a comment counts as a change, so the eval grades rather than skips blind.
 */
export async function commentsCheck(tools) {
  if (!tools) return null;
  try {
    const url = pathToFileURL(path.resolve(tools, 'comment-only/git.ts')).href;
    const { gitIn, onlyComments, typescriptFor } = await import(/* @vite-ignore */ url);
    const api = typescriptFor();
    return (cwd, from, to, file) => onlyComments(gitIn(cwd), api, from, to, file);
  } catch (error) {
    console.error(`Counting comments as changes: ${error.message}`);
    return null;
  }
}

async function main() {
  const {
    grade,
    reason,
    stale = false,
  } = await evaluate(
    process.env,
    process.argv.slice(2),
    process.cwd(),
    lastRun,
    await commentsCheck(process.env.CI_TOOLS),
  );
  console.error(`${grade ? 'Grading' : 'Skipping the eval'}: ${reason}`);
  console.log(`run=${grade}`);
  console.log(`stale=${stale}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
