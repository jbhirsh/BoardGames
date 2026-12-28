// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { commentsCheck, decide, evaluate, lastRun } from './eval-should-grade.mjs';

const pr = (over) => ({ event: 'pull_request', action: 'synchronize', draft: false, ...over });
const passedAt = (prChanges) => ({ passed: true, prChanges });

describe('decide', () => {
  it('always grades a manual run', () => {
    expect(decide({ event: 'workflow_dispatch', prChanges: '' }).grade).toBe(true);
  });

  it('never grades a draft, even one changing the AI code', () => {
    for (const action of ['opened', 'synchronize', 'reopened']) {
      expect(decide(pr({ action, draft: true, prChanges: 'diff' })).grade).toBe(false);
    }
  });

  it('grades a PR that opens ready, reopens, or is marked ready with AI changes', () => {
    for (const action of ['opened', 'reopened', 'ready_for_review']) {
      expect(decide(pr({ action, prChanges: 'diff', last: passedAt('diff') })).grade).toBe(true);
    }
  });

  it('skips a PR with no AI changes, however it arrives', () => {
    for (const action of ['opened', 'ready_for_review', 'synchronize']) {
      expect(decide(pr({ action, prChanges: '' })).grade).toBe(false);
    }
  });

  it('grades a push that changed the AI code, including its first AI change', () => {
    expect(decide(pr({ prChanges: 'diff b', last: passedAt('diff a') })).grade).toBe(true);
    expect(decide(pr({ prChanges: 'diff', last: passedAt('') })).grade).toBe(true);
  });

  it('skips a push that left the AI code as it was at a passing run', () => {
    expect(decide(pr({ prChanges: 'diff', last: passedAt('diff') }))).toEqual({
      grade: false,
      reason: 'push: the AI code is unchanged since the last run, which passed',
    });
  });

  it('does not grade an unchanged push after a failed run again, and marks it stale so the check stays red', () => {
    const failed = { passed: false, prChanges: 'diff' };
    const result = decide(pr({ prChanges: 'diff', last: failed }));
    expect(result).toMatchObject({ grade: false, stale: true });
    expect(result.reason).toContain('run Rules Assistant Eval by hand');
    // A passing run is skipped, and is not stale.
    expect(decide(pr({ prChanges: 'diff', last: passedAt('diff') })).stale).toBeUndefined();
  });

  it('grades a push that changed the AI code since a failed run', () => {
    expect(decide(pr({ prChanges: 'diff b', last: { passed: false, prChanges: 'diff a' } })).grade).toBe(true);
  });

  it('grades a push with no earlier run to compare with', () => {
    expect(decide(pr({ prChanges: 'diff', last: null })).grade).toBe(true);
    expect(decide(pr({ prChanges: 'diff' })).grade).toBe(true);
  });

  it('grades the whole PR when the last run’s head is gone', () => {
    expect(decide(pr({ prChanges: 'diff', last: passedAt(null) }))).toEqual({
      grade: true,
      reason: 'push: the last run’s head is gone, so the PR is graded as a whole',
    });
  });
});

describe('lastRun', () => {
  const args = {
    api: 'https://api.test',
    repo: 'o/r',
    token: 't',
    workflow: 'eval.yml',
    branch: 'feature/x',
    pr: 7,
    runId: 100,
  };
  const respond = (runs, ok = true) =>
    vi.fn().mockResolvedValue({
      ok,
      status: ok ? 200 : 403,
      json: () => Promise.resolve({ workflow_runs: runs }),
    });
  const run = (over) => ({
    id: 1,
    status: 'completed',
    conclusion: 'success',
    head_sha: 'abc',
    pull_requests: [{ number: 7 }],
    ...over,
  });

  it('asks for the workflow’s runs on the branch, a manual one included', async () => {
    const fetchImpl = respond([run()]);
    expect(await lastRun(args, fetchImpl)).toEqual({ sha: 'abc', passed: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.test/repos/o/r/actions/workflows/eval.yml/runs?branch=feature%2Fx&per_page=50',
      { headers: { authorization: 'Bearer t', accept: 'application/vnd.github+json' } },
    );
  });

  it('takes the newest finished run of this PR, not this run or an unfinished one', async () => {
    const runs = [
      run({ id: 100, head_sha: 'this-run' }),
      run({ id: 99, status: 'in_progress', head_sha: 'running' }),
      run({ id: 98, pull_requests: [{ number: 3 }], head_sha: 'other-pr' }),
      run({ id: 97, conclusion: 'cancelled', head_sha: 'cancelled' }),
      run({ id: 96, head_sha: 'older' }),
    ];
    expect(await lastRun(args, respond(runs))).toEqual({ sha: 'cancelled', passed: false });
  });

  it('counts a fork’s run, which names no PR, and anything but success as not passed', async () => {
    for (const conclusion of ['failure', 'cancelled', 'timed_out', 'skipped', null]) {
      const runs = [run({ pull_requests: [], conclusion })];
      expect(await lastRun(args, respond(runs))).toEqual({ sha: 'abc', passed: false });
    }
  });

  it('counts a manual run of the branch, which is how a failed eval is tried again', async () => {
    const runs = [
      run({ id: 99, event: 'workflow_dispatch', pull_requests: [], head_sha: 'manual' }),
      run({ id: 98, conclusion: 'failure' }),
    ];
    expect(await lastRun(args, respond(runs))).toEqual({ sha: 'manual', passed: true });
  });

  it('is null with no earlier run, and throws when GitHub can’t be read', async () => {
    expect(await lastRun(args, respond([]))).toBeNull();
    await expect(lastRun(args, respond([], false))).rejects.toThrow('HTTP 403');
  });
});

describe('evaluate without a repository', () => {
  it('always grades a manual run, without reading the repo', async () => {
    const ctx = { GITHUB_EVENT_NAME: 'workflow_dispatch' };
    expect((await evaluate(ctx, ['api'], '/nonexistent')).grade).toBe(true);
  });
});

describe('a manual run’s evals input', () => {
  const ctx = (EVALS) => ({ GITHUB_EVENT_NAME: 'workflow_dispatch', EVAL_NAME: 'rules', EVALS });

  it('grades every eval unless the input names some', async () => {
    for (const evals of [undefined, '', 'all', 'tools, all', 'rules', 'write-up, rules']) {
      expect((await evaluate(ctx(evals), ['api'], '/nonexistent')).grade).toBe(true);
    }
  });

  it('skips an eval the input leaves out, without reading the repo', async () => {
    for (const evals of ['tools', 'write-up,tools']) {
      expect(await evaluate(ctx(evals), ['api'], '/nonexistent')).toEqual({
        grade: false,
        reason: 'a manual run that did not ask for the rules eval',
      });
    }
  });
});

describe('commentsCheck', () => {
  it('is null with no checkout, or one without the check', async () => {
    expect(await commentsCheck(undefined)).toBeNull();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await commentsCheck('/nonexistent')).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Counting comments as changes'));
    log.mockRestore();
  });
});
