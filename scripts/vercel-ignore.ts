// Vercel's Ignored Build Step (vercel.json's `ignoreCommand`): skips a preview
// build when nothing that changed since the branch's last deployment can
// change the deployed site, so a push of only tests, CI, docs or evals spends
// none of Vercel's daily deployment cap (the free plan's 100 a day, shared
// with production, which then fails every build with "Resource is limited").
//
// Exit code, as Vercel reads it: 0 skips the build, 1 runs it. It builds
// whenever it can't tell: production, a commit the clone doesn't have, any
// git or GitHub error. Only a clean answer "every changed file is one the
// site never reads" skips.
//
// What a push is compared with: VERCEL_GIT_PREVIOUS_SHA, the last successful
// deployment of this branch, so commits skipped earlier count in the next
// push's diff and a skipped push never hides a change from the one after it.
// A branch's first push has none, so it is compared with its pull request's
// base (a stacked PR's is the branch below it), or with main when it has no
// pull request yet. That base is read from GitHub, and fetched by commit,
// the repository being public. A commit identical to the one compared with
// (a message-only amend, a rebase onto an unchanged base) changes no files
// and is skipped too.
//
//   VERCEL_ENV                 production always builds
//   VERCEL_GIT_PREVIOUS_SHA    the branch's last deployed commit
//   VERCEL_GIT_COMMIT_SHA      the pushed commit
//   VERCEL_GIT_PULL_REQUEST_ID, VERCEL_GIT_REPO_OWNER, VERCEL_GIT_REPO_SLUG
//                              where a first push's base comes from
//
// What the site never reads is IGNORABLE below. The smoke workflows are left
// out of it (a change to them must be smoke-tested). Nothing under scripts/ is
// listed (the build command runs several of them), nor e2e/fixtures/
// (vite.config.ts imports files.ts), nor a config file.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export type Env = Record<string, string | undefined>;

const IGNORABLE: RegExp[] = [
  /\.md$/, // docs, CLAUDE.md, the PR template
  /^docs\//, // the README's screenshots
  /^\.github\/(?!workflows\/smoke)/, // workflows and CI settings, but not the smoke workflows: a change to them is smoke-tested
  /^eval\//, // the answer-quality evals
  /^e2e\/[^/]+\.(spec|shots)\.ts$/, // Playwright specs; not e2e/fixtures/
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

/** Fetches a ref or commit of a repository into the clone (`cwd`, the current folder by default) and returns its commit, or null. */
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
export async function firstPushBase(env: Env, fetchApi: typeof fetch = fetch): Promise<string | null> {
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
  return fetchCommit(`https://github.com/${owner}/${repo}.git`, ref);
}

/** Whether the build should run: false only when every changed file is ignorable. */
export async function shouldBuild(
  env: Env,
  deps: Deps = { diff: changedFiles, base: firstPushBase },
): Promise<boolean> {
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
    build ? 'vercel-ignore: building.' : 'vercel-ignore: only tests, docs, CI or evals changed, skipping the build.',
  );
  process.exit(build ? 1 : 0);
}
