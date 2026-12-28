// Vercel's Ignored Build Step: skips preview builds that can't change the
// site. This saves the free plan's 100 daily deployments, shared with
// production. Exit 0 skips, 1 builds. When unsure, it builds.
//
//   VERCEL_ENV                 production always builds.
//   VERCEL_GIT_PREVIOUS_SHA    the branch's last deployed commit.
//   VERCEL_GIT_COMMIT_SHA      the pushed commit.
//   VERCEL_GIT_PULL_REQUEST_ID, VERCEL_GIT_REPO_OWNER, VERCEL_GIT_REPO_SLUG
//                              where a first push's base comes from.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export type Env = Record<string, string | undefined>;

// Left out, so they build: smoke workflows, the rest of scripts/, e2e/fixtures/ and config files.
// The build or a smoke test needs them. A test fails if the build imports a listed file.
const IGNORABLE: RegExp[] = [
  /\.md$/, // docs, CLAUDE.md, the PR template
  /^docs\//, // the README's screenshots
  /^\.github\/(?!workflows\/smoke)/, // workflows and CI settings, but not the smoke workflows: a change to them is smoke-tested
  /^eval\//, // the answer-quality evals
  /^e2e\/(?!fixtures\/)/, // Playwright specs, screenshot scenarios and their helpers
  /^playwright\.config\.ts$/,
  /^test-fixtures\//, // the tests' data
  /^scripts\/gif[-./]/, // PR GIFs: the recorder, its setup and its scenarios
  /(^|\/)__tests__\//, // unit tests and their helpers
  /\.test\.(ts|tsx|mjs)$/, // a test beside its module
];

/** Whether the deployed site can't depend on this path. */
export function isIgnorable(path: string): boolean {
  return IGNORABLE.some((pattern) => pattern.test(path));
}

/** The files changed from one commit to another, or null when git can't say. `cwd` is the clone (the current folder by default). */
export function changedFiles(previous: string, head: string, cwd?: string): string[] | null {
  try {
    const out = execFileSync('git', ['diff', '--name-only', '-z', previous, head], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

const SHA = /^[0-9a-f]{40}$/;
const NAME = /^[\w.-]+$/;
const FETCH_TIMEOUT_MS = 10_000;

/** What the script asks of the world, so a test can answer instead. */
export type Deps = {
  diff: (previous: string, head: string) => string[] | null;
  /** The commit a branch's first push is compared with, fetched into the clone, or null. */
  base: (env: Env) => Promise<string | null>;
};

/** Fetches a ref or commit into the clone at `cwd`; returns its commit, or null. */
export function fetchCommit(url: string, ref: string, cwd?: string): string | null {
  try {
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: FETCH_TIMEOUT_MS,
      }).trim();
    git('fetch', '--no-tags', '--depth=1', url, ref);
    const sha = git('rev-parse', 'FETCH_HEAD');
    return SHA.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/** A first push's base: its pull request's base branch (a stacked PR's is the one below), else main. */
export async function firstPushBase(
  env: Env,
  fetchApi: typeof fetch = fetch,
  fetchInto: (url: string, ref: string) => string | null = fetchCommit,
): Promise<string | null> {
  const { VERCEL_GIT_REPO_OWNER: owner, VERCEL_GIT_REPO_SLUG: repo, VERCEL_GIT_PULL_REQUEST_ID: pull } = env;
  if (!owner || !repo || !NAME.test(owner) || !NAME.test(repo)) return null;
  let ref = 'main';
  if (pull) {
    if (!/^\d+$/.test(pull)) return null;
    try {
      const response = await fetchApi(`https://api.github.com/repos/${owner}/${repo}/pulls/${pull}`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'vercel-ignore' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const body: unknown = await response.json();
      const base =
        typeof body === 'object' && body !== null && 'base' in body ? (body.base as { sha?: unknown } | null) : null;
      if (typeof base?.sha !== 'string' || !SHA.test(base.sha)) return null;
      ref = base.sha;
    } catch {
      return null;
    }
  }
  return fetchInto(`https://github.com/${owner}/${repo}.git`, ref);
}

/** Whether the build should run: false only when every changed file is ignorable. */
export async function shouldBuild(
  env: Env,
  deps: Deps = { diff: changedFiles, base: firstPushBase },
): Promise<boolean> {
  // It compares with the last successful deploy, so skipped commits count next time. A first push compares
  // with its PR's base (from GitHub, public), else main.
  const { VERCEL_ENV, VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_GIT_COMMIT_SHA: head } = env;
  if (VERCEL_ENV !== 'preview') return true;
  if (!head || !SHA.test(head)) return true;
  const from = previous ? (SHA.test(previous) ? previous : null) : await deps.base(env);
  if (from === null) return true;
  const files = deps.diff(from, head);
  return files === null || !files.every(isIgnorable);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const build = await shouldBuild(process.env);
  console.log(
    build
      ? 'vercel-ignore: building.'
      : 'vercel-ignore: only tests, GIFs, docs, CI or evals changed, skipping the build.',
  );
  process.exit(build ? 1 : 0);
}
