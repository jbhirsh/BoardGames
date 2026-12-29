// Passes the required check `Answer-Quality Eval` on a PR that changes nothing the evals grade.
// eval.yml's `paths:` starts no run for one, so E2E's first job reports for it. It only reports a
// pass, after reading the whole file list. A missing check holds the merge.
//
//   node eval-skipped.mjs
//
// Reads GITHUB_REPOSITORY, GITHUB_TOKEN (`checks: write`), GITHUB_API_URL, PR_NUMBER, AFTER (the
// head), and eval.yml from the checkout it runs in.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const CHECK = 'Answer-Quality Eval';
// GitHub lists at most this many files of a PR.
const MOST_FILES = 3000;

/**
 * The `paths:` of eval.yml's pull_request trigger. It reads a file and a `dir/**`, plain or in
 * single quotes. Anything else in the list throws, rather than be matched wrong.
 */
export function filterPaths(workflow) {
  // Everything indented past `paths:`, so no entry is left out by ending the list early.
  const block = /^ {4}paths:\n((?:(?: {5,}.*|[ \t]*(?:#.*)?)\n)+)/m.exec(workflow)?.[1] ?? '';
  const lines = block.split('\n').filter((line) => !/^\s*(#|$)/.test(line));
  if (lines.length === 0) throw new Error('eval.yml has no `paths:` list to read');
  const paths = lines.map((line) => /^ {6}- (?:'([\w./*-]+)'|([\w./*-]+))$/.exec(line.trimEnd()));
  const odd = lines.filter((_, i) => !/^[\w./-]+(\/\*\*)?$/.test(paths[i]?.[1] ?? paths[i]?.[2] ?? ''));
  if (odd.length > 0) throw new Error(`eval.yml's paths hold a line this can't read: ${odd.join(', ')}`);
  return paths.map((m) => m[1] ?? m[2]);
}

/** Whether the filter takes this file. */
export function matches(file, paths) {
  return paths.some((p) => (p.endsWith('/**') ? file.startsWith(p.slice(0, -2)) : file === p));
}

/**
 * Reports the pass, or says why it leaves the check to eval.yml or unreported.
 *
 * @returns {Promise<string>} what it did
 */
export async function report(env, paths, fetchImpl = fetch) {
  const repo = `${env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${env.GITHUB_REPOSITORY}`;
  const call = async (url, init) => {
    const r = await fetchImpl(`${repo}/${url}`, {
      ...init,
      headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json' },
    });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  };
  const files = [];
  for (let page = 1; ; page++) {
    const batch = await call(`pulls/${env.PR_NUMBER}/files?per_page=100&page=${page}`);
    files.push(...batch);
    if (batch.length < 100) break;
  }
  // Asked after the list, so a push that arrived meanwhile is caught: its own run reports.
  const { head } = await call(`pulls/${env.PR_NUMBER}`);
  if (head.sha !== env.AFTER) return 'the PR has moved on: the newer push reports for itself';
  if (files.length >= MOST_FILES) return 'the file list may be cut short: run Rules Assistant Eval by hand';
  const graded = files.flatMap((f) => [f.filename, f.previous_filename]).filter((file) => file && matches(file, paths));
  if (graded.length > 0) return `eval.yml reports: the PR changes ${graded.slice(0, 3).join(', ')}`;
  await call('check-runs', {
    method: 'POST',
    body: JSON.stringify({
      name: CHECK,
      head_sha: env.AFTER,
      status: 'completed',
      conclusion: 'success',
      output: {
        title: 'Not needed: the PR changes nothing the evals grade',
        summary: "None of the PR's files is in eval.yml's `paths:`, so no eval ran.",
      },
    }),
  });
  return 'reported the check as passed: the PR changes nothing the evals grade';
}

async function main() {
  console.log(await report(process.env, filterPaths(readFileSync('.github/workflows/eval.yml', 'utf8'))));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
