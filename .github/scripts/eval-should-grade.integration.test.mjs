// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { evaluate } from './eval-should-grade.mjs';

// Real git histories in throwaway repos: a bare "origin" (no network) and a CI-like clone. The
// user's git config and inherited GIT_* variables are kept out: a hook's GIT_DIR would hit
// the pushed repo.
describe('evaluate', () => {
  const AI = ['api/ai.ts', 'eval'];
  const dirs = [];
  const inherited = Object.keys(process.env).filter((key) => key.startsWith('GIT_'));
  beforeAll(() => {
    for (const key of inherited) vi.stubEnv(key, undefined);
  });
  afterAll(() => vi.unstubAllEnvs());
  afterEach(() => {
    for (const d of dirs.splice(0)) if (d !== template) rmSync(d, { recursive: true, force: true });
  });
  afterAll(() => {
    if (template) rmSync(template, { recursive: true, force: true });
  });

  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !inherited.includes(key))),
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
  };
  const sh = (cwd, ...args) =>
    execFileSync('git', args, {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

  const lines = 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\nl\n';

  /** The base repository, built once with git, on a new branch `pr`. Each test's own is a copy of it. */
  let template;
  function baseRepo() {
    const root = mkdtempSync(path.join(tmpdir(), 'eval-grade-base-'));
    dirs.push(root);
    const origin = path.join(root, 'origin.git');
    const cwd = path.join(root, 'w');
    sh(root, 'init', '-q', '--bare', origin);
    sh(root, 'init', '-q', '-b', 'main', cwd);
    // Relative, so a copy's origin is the one beside it.
    sh(cwd, 'remote', 'add', 'origin', '../origin.git');
    for (const [file, text] of Object.entries({
      'api/ai.ts': lines,
      'eval/run.ts': 'x\n',
      'README.md': 'r\n',
      'src/app.ts': 's\n',
    })) {
      mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
      writeFileSync(path.join(cwd, file), text);
    }
    sh(cwd, 'add', '-A');
    sh(cwd, 'commit', '-q', '-m', 'base');
    sh(cwd, 'push', '-q', 'origin', 'main');
    sh(cwd, 'fetch', '-q', 'origin');
    sh(cwd, 'checkout', '-q', '-b', 'pr');
    return root;
  }

  function repo() {
    template ??= baseRepo();
    const root = mkdtempSync(path.join(tmpdir(), 'eval-grade-'));
    dirs.push(root);
    cpSync(template, root, { recursive: true });
    const origin = path.join(root, 'origin.git');
    const cwd = path.join(root, 'w');
    const git = (...args) => sh(cwd, ...args);
    // `git rev-parse HEAD`, without starting git.
    const head = () => {
      const at = (name) => readFileSync(path.join(cwd, '.git', name), 'utf8').trim();
      return at(at('HEAD').replace(/^ref: /, ''));
    };
    const commit = (message, files) => {
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
        writeFileSync(path.join(cwd, file), text);
      }
      git('add', '-A');
      git('commit', '-q', '-m', message);
      return head();
    };
    return { root, origin, cwd, git, commit, head, lines };
  }

  // The last argument stands in for GitHub's API: the last finished run, `{ sha, passed }`, or null.
  const run = (cwd, vars, last = null) =>
    evaluate(
      { GITHUB_EVENT_NAME: 'pull_request', DRAFT: 'false', BASE_REF: 'main', ...vars },
      AI,
      cwd,
      async () => last,
    );
  // A push to `after`, the last finished run having been on `sha`.
  const pushed = async (cwd, sha, after, passed = true) =>
    (await run(cwd, { ACTION: 'synchronize', AFTER: after }, { sha, passed })).grade;

  // Stands in for jbhirsh/ci's check: the two versions match once `//` lines are dropped.
  const commentsOnly = (cwd, from, to, file) => {
    const code = (sha) => sh(cwd, 'show', `${sha}:${file}`).replace(/^\/\/.*\n?/gm, '');
    try {
      return code(from) === code(to);
    } catch {
      return false;
    }
  };
  const withComments = (cwd, vars, last = null) =>
    evaluate(
      { GITHUB_EVENT_NAME: 'pull_request', DRAFT: 'false', BASE_REF: 'main', ...vars },
      AI,
      cwd,
      async () => last,
      commentsOnly,
    );

  it('skips a PR that changes only comments in AI files', async () => {
    const { cwd, commit, lines } = repo();
    const head = commit('comment', { 'api/ai.ts': `// why\n${lines}` });
    expect((await withComments(cwd, { ACTION: 'ready_for_review', AFTER: head })).grade).toBe(false);
    expect((await run(cwd, { ACTION: 'ready_for_review', AFTER: head })).grade).toBe(true);
  });

  it('grades a PR that changes code as well as comments in AI files', async () => {
    const { cwd, commit, lines } = repo();
    commit('comment', { 'api/ai.ts': `// why\n${lines}` });
    const code = commit('code', { 'eval/run.ts': 'y\n' });
    expect((await withComments(cwd, { ACTION: 'ready_for_review', AFTER: code })).grade).toBe(true);
  });

  it('does not regrade a push that changes only comments', async () => {
    const { cwd, commit, lines } = repo();
    const first = commit('code', { 'api/ai.ts': `${lines}m\n` });
    const second = commit('comment', { 'api/ai.ts': `// why\n${lines}m\n` });
    const push = { ACTION: 'synchronize', AFTER: second };
    expect(await withComments(cwd, push, { sha: first, passed: true })).toMatchObject({ grade: false });
  });

  it('marks a push that changes only comments stale after a failed run', async () => {
    const { cwd, commit, lines } = repo();
    const first = commit('code', { 'api/ai.ts': `${lines}m\n` });
    const second = commit('comment', { 'api/ai.ts': `// why\n${lines}m\n` });
    const push = { ACTION: 'synchronize', AFTER: second };
    expect(await withComments(cwd, push, { sha: first, passed: false })).toMatchObject({ stale: true });
  });

  it('regrades a push that changes code beside a comment graded before', async () => {
    const { cwd, commit, lines } = repo();
    const second = commit('comment', { 'api/ai.ts': `// why\n${lines}m\n` });
    const third = commit('code', { 'api/ai.ts': `// why\n${lines}n\n` });
    const push = { ACTION: 'synchronize', AFTER: third };
    expect((await withComments(cwd, push, { sha: second, passed: true })).grade).toBe(true);
  });

  it('skips a PR that touches no AI code, opened or marked ready', async () => {
    const { cwd, commit } = repo();
    const head = commit('docs', { 'README.md': 'r2\n' });
    expect((await run(cwd, { ACTION: 'opened', AFTER: head })).grade).toBe(false);
    expect((await run(cwd, { ACTION: 'ready_for_review', AFTER: head })).grade).toBe(false);
  });

  it('grades a ready PR that touches AI code, but not as a draft', async () => {
    const { cwd, commit, lines } = repo();
    const head = commit('ai', { 'api/ai.ts': lines.replace('c\n', 'C\n') });
    expect((await run(cwd, { ACTION: 'ready_for_review', AFTER: head })).grade).toBe(true);
    expect((await run(cwd, { ACTION: 'opened', AFTER: head, DRAFT: 'true' })).grade).toBe(false);
  });

  /** The first `upTo` pushes of a PR of four: docs, AI code, more docs, more AI code. */
  function fourPushes(upTo) {
    const { cwd, commit, lines } = repo();
    const heads = [
      ['docs', { 'README.md': 'r2\n' }],
      ['ai', { 'api/ai.ts': lines.replace('c\n', 'C\n') }],
      ['more docs', { 'src/app.ts': 's2\n' }],
      ['eval', { 'eval/run.ts': 'y\n' }],
    ]
      .slice(0, upTo)
      .map(([message, files]) => commit(message, files));
    return { cwd, heads };
  }

  it('on a push, grades the first AI change', async () => {
    const { cwd, heads } = fourPushes(2);
    expect(await pushed(cwd, heads[0], heads[1])).toBe(true);
  });

  it('on a push that leaves AI code alone, skips after a passing run', async () => {
    const { cwd, heads } = fourPushes(3);
    expect(await pushed(cwd, heads[1], heads[2])).toBe(false);
  });

  it('on a push that leaves AI code alone, is stale after a run that didn’t pass', async () => {
    const { cwd, heads } = fourPushes(3);
    // The AI push's grade failed, errored or was cancelled. A docs push isn't graded again (it costs
    // money), and `stale` keeps the check red.
    const result = await run(cwd, { ACTION: 'synchronize', AFTER: heads[2] }, { sha: heads[1], passed: false });
    expect(result).toMatchObject({ grade: false, stale: true });
  });

  it('on a push, grades a second AI change after a passing run', async () => {
    const { cwd, heads } = fourPushes(4);
    expect(await pushed(cwd, heads[2], heads[3])).toBe(true);
  });

  it('on a push, grades when there is no run to compare with', async () => {
    const { cwd, heads } = fourPushes(3);
    expect((await run(cwd, { ACTION: 'synchronize', AFTER: heads[2] }, null)).grade).toBe(true);
  });

  it('compares with the last run’s head, past commits that never got a run', async () => {
    const { cwd, commit, lines } = repo();
    const graded = commit('ai', { 'api/ai.ts': lines.replace('c\n', 'C\n') });
    // Pushed while the PR had a conflict, or with a skip-ci marker: no run.
    commit('more ai', { 'api/ai.ts': lines.replace('c\n', 'C2\n') });
    const docs = commit('docs', { 'README.md': 'r2\n' });
    expect(await pushed(cwd, graded, docs)).toBe(true);
  });

  it('passes over a commit that never got a run and left the AI code alone', async () => {
    const { cwd, commit, lines } = repo();
    const graded = commit('ai', { 'api/ai.ts': lines.replace('c\n', 'C\n') });
    commit('docs only', { 'README.md': 'r3\n' });
    const later = commit('more docs', { 'src/app.ts': 's3\n' });
    expect(await pushed(cwd, graded, later)).toBe(false);
  });

  it('skips a reworded amend', async () => {
    const { cwd, git, commit, head, lines } = repo();
    const first = commit('ai', { 'api/ai.ts': lines.replace('g\n', 'G\n') });
    git('commit', '-q', '--amend', '-m', 'reworded');
    expect(head()).not.toBe(first);
    expect(await pushed(cwd, first, head())).toBe(false);
  });

  /** Moves main on: an AI path the PR doesn't touch, and lines added above the PR's AI change. */
  function moveMain({ git, commit, lines }) {
    git('checkout', '-q', 'main');
    commit('main moves', {
      'eval/run.ts': 'z\n',
      'api/ai.ts': `top\n${lines.replace('d\n', 'D\nD2\n')}`,
    });
    // Moves origin/main here too.
    git('push', '-q', 'origin', 'main');
    git('checkout', '-q', 'pr');
  }

  it('skips a rebase that only brings in main', async () => {
    const pr = repo();
    const before = pr.commit('ai', { 'api/ai.ts': pr.lines.replace('g\n', 'G\n') });
    moveMain(pr);
    pr.git('rebase', '-q', 'main');
    expect(pr.head()).not.toBe(before);
    expect(await pushed(pr.cwd, before, pr.head())).toBe(false);
  });

  it('skips a merge that only brings in main', async () => {
    const pr = repo();
    const docs = pr.commit('docs', { 'README.md': 'r2\n' });
    moveMain(pr);
    pr.git('merge', '-q', '--no-edit', 'origin/main');
    expect(pr.head()).not.toBe(docs);
    expect(await pushed(pr.cwd, docs, pr.head())).toBe(false);
  });

  it('sees a second edit to a binary file', async () => {
    const { cwd, commit } = repo();
    const one = commit('bin', { 'eval/data.bin': Buffer.from([0, 1, 2, 0]) });
    const two = commit('bin 2', { 'eval/data.bin': Buffer.from([0, 9, 9, 0]) });
    expect(await pushed(cwd, one, two)).toBe(true);
  });

  it('reads a diff larger than a megabyte', async () => {
    const { cwd, commit } = repo();
    const big = commit('big', { 'eval/big.txt': 'rulebook line\n'.repeat(80_000) });
    // Read, not graded by the can't-read fallback.
    expect(await run(cwd, { ACTION: 'ready_for_review', AFTER: big })).toEqual({
      grade: true,
      reason: 'ready_for_review: the PR changes AI code',
    });
  });

  const unreadable = { grade: true, reason: 'the PR or its earlier runs could not be read, so it is graded' };

  it('grades when the PR’s history can’t be read', async () => {
    const { cwd } = repo();
    expect(await run(cwd, { ACTION: 'opened', AFTER: 'f'.repeat(40) })).toEqual(unreadable);
  });

  it('grades when the PR’s earlier runs can’t be read', async () => {
    const { cwd, commit, lines } = repo();
    const head = commit('ai', { 'api/ai.ts': lines.replace('c\n', 'C\n') });
    const offline = async () => {
      throw new Error('runs: HTTP 403');
    };
    const ctx = {
      GITHUB_EVENT_NAME: 'pull_request',
      DRAFT: 'false',
      BASE_REF: 'main',
      ACTION: 'synchronize',
      AFTER: head,
    };
    expect(await evaluate(ctx, AI, cwd, offline)).toEqual(unreadable);
  });

  it('grades the PR as a whole when the last run’s head can’t be found', async () => {
    const { cwd, commit, lines } = repo();
    const head = commit('ai', { 'api/ai.ts': lines.replace('c\n', 'C\n') });
    expect(await run(cwd, { ACTION: 'synchronize', AFTER: head }, { sha: '1'.repeat(40), passed: true })).toEqual({
      grade: true,
      reason: 'push: the last run’s head is gone, so the PR is graded as a whole',
    });
  });

  it('fetches a force-pushed-over head that only origin still has', async () => {
    const { root, origin, git, commit, head, lines } = repo();
    const old = commit('ai', { 'api/ai.ts': lines.replace('c\n', 'C\n') });
    git('push', '-q', 'origin', 'pr');
    git('commit', '-q', '--amend', '-m', 'reworded');
    git('push', '-q', '-f', 'origin', 'pr');
    // A checkout like CI's, without the old head: the base, with only the PR's new head fetched.
    const ci = path.join(root, 'ci');
    cpSync(path.join(template, 'w'), ci, { recursive: true });
    appendFileSync(path.join(origin, 'config'), '[uploadpack]\n\tallowAnySHA1InWant = true\n');
    sh(ci, 'fetch', '-q', 'origin', 'pr');
    expect(() => sh(ci, 'cat-file', '-e', old)).toThrow();
    expect(await pushed(ci, old, head())).toBe(false);
  });

  it('looks up the last run only for a push, with the run’s context', async () => {
    const { cwd, commit, lines } = repo();
    const one = commit('ai', { 'api/ai.ts': lines.replace('c\n', 'C\n') });
    const two = commit('docs', { 'README.md': 'r2\n' });
    const find = vi.fn().mockResolvedValue({ sha: one, passed: true });
    const ctx = {
      GITHUB_EVENT_NAME: 'pull_request',
      DRAFT: 'false',
      BASE_REF: 'main',
      HEAD_REF: 'pr',
      PR_NUMBER: '7',
      ACTION: 'synchronize',
      AFTER: two,
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_TOKEN: 't',
      GITHUB_RUN_ID: '100',
      WORKFLOW_FILE: 'eval.yml',
    };
    expect((await evaluate(ctx, AI, cwd, find)).grade).toBe(false);
    expect(find).toHaveBeenCalledWith({
      api: 'https://api.github.com',
      repo: 'o/r',
      token: 't',
      workflow: 'eval.yml',
      branch: 'pr',
      pr: '7',
      runId: '100',
    });
    find.mockClear();
    await evaluate({ ...ctx, ACTION: 'ready_for_review' }, AI, cwd, find);
    expect(find).not.toHaveBeenCalled();
  });
});

describe('the command line', () => {
  it('prints run=… for $GITHUB_OUTPUT and the reason to stderr', () => {
    // Vitest runs from the repository root.
    const script = path.resolve('.github/scripts/eval-should-grade.mjs');
    const out = execFileSync('node', [script, 'api'], {
      env: { ...process.env, GITHUB_EVENT_NAME: 'workflow_dispatch' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    expect(out).toBe('run=true\nstale=false\n');
  });
});
