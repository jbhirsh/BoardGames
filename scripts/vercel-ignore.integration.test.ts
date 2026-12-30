// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changedFiles, fetchCommit, firstPushBase } from './vercel-ignore.ts';

// A hook's GIT_DIR would point the script's git at the repository being pushed.
beforeEach(() => {
  for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) vi.stubEnv(key, undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('firstPushBase', () => {
  it("has no base when git can't fetch the pull request's", async () => {
    const answer = (() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ base: { sha: 'a'.repeat(40) } }) })) as unknown;
    // git is pointed at a folder that isn't there, so it never reaches GitHub.
    vi.stubEnv('GIT_CONFIG_COUNT', '1');
    vi.stubEnv('GIT_CONFIG_KEY_0', 'url./nonexistent/.insteadOf');
    vi.stubEnv('GIT_CONFIG_VALUE_0', 'https://github.com/');
    const env = {
      VERCEL_GIT_REPO_OWNER: 'jbhirsh',
      VERCEL_GIT_REPO_SLUG: 'BoardGames',
      VERCEL_GIT_PULL_REQUEST_ID: '1',
    };
    expect(await firstPushBase(env, answer as typeof fetch)).toBeNull();
  });
});

describe('changedFiles', () => {
  function repo() {
    const dir = mkdtempSync(join(tmpdir(), 'ignore-'));
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir } }).trim();
    git('init', '-q');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    return { dir, git };
  }

  it('lists the files that differ between two commits, names with spaces included', () => {
    const { dir, git } = repo();
    writeFileSync(join(dir, 'a.txt'), '1');
    git('add', 'a.txt');
    git('commit', '-qm', 'one');
    const first = git('rev-parse', 'HEAD');
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'b c.ts'), '2');
    git('add', '.');
    git('commit', '-qm', 'two');
    const second = git('rev-parse', 'HEAD');
    git('commit', '-q', '--allow-empty', '-m', 'three');
    const third = git('rev-parse', 'HEAD');
    expect(changedFiles(first, second, dir)).toEqual(['src/b c.ts']);
    expect(changedFiles(second, third, dir)).toEqual([]);
    expect(changedFiles('c'.repeat(40), third, dir)).toBeNull();
  });

  it('fetches a ref of another repository into the clone, and says null for one it cannot reach', () => {
    const source = repo();
    writeFileSync(join(source.dir, 'a.txt'), '1');
    source.git('add', 'a.txt');
    source.git('commit', '-qm', 'one');
    const sha = source.git('rev-parse', 'HEAD');
    const branch = source.git('rev-parse', '--abbrev-ref', 'HEAD');
    const clone = repo();
    expect(fetchCommit(source.dir, branch, clone.dir)).toBe(sha);
    expect(fetchCommit(source.dir, 'nothing-here', clone.dir)).toBeNull();
  });
});
