// Vercel's Ignored Build Step (vercel.json's `ignoreCommand`): skips a preview
// build when nothing that changed since the branch's last deployment can
// change the deployed site, so a push of only tests, CI, docs or evals spends
// none of Vercel's daily deployment cap (the free plan's 100 a day, shared
// with production, which then fails every build with "Resource is limited").
//
// Exit code, as Vercel reads it: 0 skips the build, 1 runs it. It builds
// whenever it can't tell: production, a branch's first deployment, a
// previous commit the clone doesn't have, any git error. Only a clean answer
// "every changed file is one the site never reads" skips.
//
// VERCEL_GIT_PREVIOUS_SHA is the last successful deployment of this branch, so
// commits skipped earlier count in the next push's diff: a skipped push never
// hides a change from the one after it. A commit identical to that one
// (a message-only amend, a rebase onto an unchanged base) changes no files
// and is skipped too.
//
//   VERCEL_ENV                 production always builds
//   VERCEL_GIT_PREVIOUS_SHA    the branch's last deployed commit
//   VERCEL_GIT_COMMIT_SHA      the pushed commit
//
// What the site never reads is IGNORABLE below. Nothing under scripts/ is
// listed (the build command runs several of them), nor e2e/fixtures/
// (vite.config.ts imports files.ts), nor a config file.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export type Env = Record<string, string | undefined>;

const IGNORABLE: RegExp[] = [
  /\.md$/, // docs, CLAUDE.md, the PR template
  /^docs\//, // the README's screenshots
  /^\.github\//, // workflows and CI settings
  /^eval\//, // the answer-quality evals
  /^e2e\/[^/]+\.(spec|shots)\.ts$/, // Playwright specs; not e2e/fixtures/
  /(^|\/)__tests__\//, // unit tests and their helpers
  /\.test\.(ts|tsx|mjs)$/, // a test beside its module
];

/** Whether the deployed site can't depend on this path. */
export function isIgnorable(path: string): boolean {
  return IGNORABLE.some((pattern) => pattern.test(path));
}

/** The files changed from one commit to another, or null when git can't say. */
export function changedFiles(previous: string, head: string): string[] | null {
  try {
    const out = execFileSync('git', ['diff', '--name-only', '-z', previous, head], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

const SHA = /^[0-9a-f]{40}$/;

/** Whether the build should run: false only when every changed file is ignorable. */
export function shouldBuild(
  env: Env,
  diff: (previous: string, head: string) => string[] | null = changedFiles,
): boolean {
  const { VERCEL_ENV, VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_GIT_COMMIT_SHA: head } = env;
  if (VERCEL_ENV !== 'preview') return true;
  if (!previous || !head || !SHA.test(previous) || !SHA.test(head)) return true;
  const files = diff(previous, head);
  return files === null || !files.every(isIgnorable);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const build = shouldBuild(process.env);
  console.log(
    build ? 'vercel-ignore: building.' : 'vercel-ignore: only tests, docs, CI or evals changed, skipping the build.',
  );
  process.exit(build ? 1 : 0);
}
