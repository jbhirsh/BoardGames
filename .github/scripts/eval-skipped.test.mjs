// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { filterPaths, matches, report } from './eval-skipped.mjs';

const workflow = readFileSync('.github/workflows/eval.yml', 'utf8');
const paths = filterPaths(workflow);
const env = {
  GITHUB_API_URL: 'https://api.test',
  GITHUB_REPOSITORY: 'o/r',
  GITHUB_TOKEN: 't',
  PR_NUMBER: '7',
  AFTER: 'head',
};

/** GitHub as the script asks it: the PR's files in pages of 100, then its head. */
function github(files, { head = 'head', fail } = {}) {
  return vi.fn(async (url) => {
    if (fail && url.includes(fail)) return { ok: false, status: 500 };
    const page = Number(/&page=(\d+)/.exec(url)?.[1]);
    const body = page ? files.slice((page - 1) * 100, page * 100) : { head: { sha: head } };
    return { ok: true, json: async () => body };
  });
}
const posted = (fetch) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST');
const named = (...names) => names.map((filename) => ({ filename }));

describe('filterPaths', () => {
  it('covers every file the job hands to eval-should-grade', () => {
    const asked = [...workflow.matchAll(/eval-should-grade\.mjs\n([^>]+)>>/g)].flatMap((m) => m[1].trim().split(/\s+/));
    expect(asked.length).toBeGreaterThan(20);
    for (const path of asked) {
      expect(matches(path, paths) || matches(`${path}/x.ts`, paths), path).toBe(true);
    }
  });

  it('refuses a workflow with no list, or a pattern it would match wrong', () => {
    expect(() => filterPaths('on:\n  pull_request:\n')).toThrow('no `paths:`');
    expect(() => filterPaths('    paths:\n      - src/*.ts\n')).toThrow('src/*.ts');
    expect(() => filterPaths("    paths:\n      - '!eval/**'\n")).toThrow('!eval/**');
  });

  it.each(['- "a.ts"', '- a.ts # why', '-a.ts', '  - a.ts'])('refuses the line %s', (line) => {
    expect(() => filterPaths(`    paths:\n      - b.ts\n      ${line}\n`)).toThrow(line.trim());
  });

  it('reads past a blank line or an outdented comment, and stops at the next key', () => {
    expect(filterPaths('    paths:\n      - a.ts\n\n  # why\n      - b.ts\n  workflow_dispatch:\n')).toEqual([
      'a.ts',
      'b.ts',
    ]);
  });

  it('reads quoted entries past comments', () => {
    expect(filterPaths("    paths:\n      # why\n      - 'eval/**'\n      - a.ts\n")).toEqual(['eval/**', 'a.ts']);
  });
});

describe('matches', () => {
  it('takes a named file and anything under a `/**`, only', () => {
    expect(matches('eval/cards/x.ts', ['eval/**'])).toBe(true);
    expect(matches('evaluate.ts', ['eval/**'])).toBe(false);
    expect(matches('a.ts', ['a.ts'])).toBe(true);
    expect(matches('a.tsx', ['a.ts'])).toBe(false);
  });
});

describe('report', () => {
  it('passes the required check on the head when the PR changes nothing graded', async () => {
    const fetch = github(named('src/App.tsx', 'e2e/x.spec.ts'));
    await expect(report(env, paths, fetch)).resolves.toContain('passed');
    const [[url, init]] = posted(fetch);
    expect(url).toBe('https://api.test/repos/o/r/check-runs');
    expect(JSON.parse(init.body)).toMatchObject({
      name: 'Answer-Quality Eval',
      head_sha: 'head',
      conclusion: 'success',
    });
    // The job's name is the required check's: the two must stay the same.
    expect(workflow).toContain('    name: Answer-Quality Eval\n');
  });

  it.each([
    ['a graded file', named('src/App.tsx', 'api/_lib/writeUp.ts')],
    ['a rename away from one', [{ filename: 'src/x.ts', previous_filename: 'eval/judge.ts' }]],
    ['a graded file on a later page', [...named(...Array(100).fill('src/a.ts')), ...named('eval/judge.ts')]],
    ['a list that may be cut short', named(...Array(3000).fill('src/a.ts'))],
  ])('reports nothing for %s', async (_what, files) => {
    const fetch = github(files);
    await report(env, paths, fetch);
    expect(posted(fetch)).toEqual([]);
  });

  it('reports nothing once the PR has moved on', async () => {
    const fetch = github(named('src/App.tsx'), { head: 'newer' });
    await expect(report(env, paths, fetch)).resolves.toContain('moved on');
    expect(posted(fetch)).toEqual([]);
  });

  it.each(['/files', '/pulls/7'])('fails, reporting nothing, when %s cannot be read', async (fail) => {
    const fetch = github(named('src/App.tsx'), { fail });
    await expect(report(env, paths, fetch)).rejects.toThrow('HTTP 500');
    expect(posted(fetch)).toEqual([]);
  });
});
