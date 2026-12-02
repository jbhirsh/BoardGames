// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedFiles, isIgnorable, shouldBuild } from './vercel-ignore.ts';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const PREVIEW = { VERCEL_ENV: 'preview', VERCEL_GIT_PREVIOUS_SHA: A, VERCEL_GIT_COMMIT_SHA: B };
const diffing = (files: string[] | null) => () => files;

describe('isIgnorable', () => {
  it.each([
    'README.md',
    'CLAUDE.md',
    '.github/workflows/ci.yml',
    '.github/ci.json',
    'docs/screenshots/home.png',
    'eval/golden-set.json',
    'e2e/admin.spec.ts',
    'e2e/readme.shots.ts',
    'src/__tests__/helpers/rows.ts',
    'src/__tests__/foo.test.tsx',
    'scripts/vercel-ignore.test.ts',
    'api/_lib/thing.test.ts',
    'scripts/extract-rules-text.test.mjs',
  ])('ignores %s', (path) => expect(isIgnorable(path)).toBe(true));

  it.each([
    'src/App.tsx',
    'api/_schema.graphql',
    'api/_db/schema.ts',
    'drizzle/0011_x.sql',
    'vercel.json',
    'package.json',
    'package-lock.json',
    'vite.config.ts',
    'scripts/db-migrate.ts',
    'scripts/check-auth-env.ts',
    'e2e/fixtures/files.ts',
    'e2e/fixtures/rules/azul.pdf',
    'e2e/fixtures.ts',
    'public/robots.txt',
    'index.html',
    'patches/pdfjs.patch',
    'src/index.css',
    'data/seed.json',
  ])('does not ignore %s', (path) => expect(isIgnorable(path)).toBe(false));
});

describe('shouldBuild', () => {
  it('skips a push of only ignorable files, or of none', () => {
    expect(shouldBuild(PREVIEW, diffing(['README.md', 'e2e/home.spec.ts']))).toBe(false);
    expect(shouldBuild(PREVIEW, diffing([]))).toBe(false);
  });

  it('builds when any file may reach the site', () => {
    expect(shouldBuild(PREVIEW, diffing(['README.md', 'src/App.tsx']))).toBe(true);
  });

  it('always builds production and anything that is not a preview', () => {
    for (const VERCEL_ENV of ['production', 'development', undefined]) {
      expect(shouldBuild({ ...PREVIEW, VERCEL_ENV }, diffing([]))).toBe(true);
    }
  });

  it('builds when it cannot tell: no previous deployment, a bad sha, a git error', () => {
    expect(shouldBuild({ ...PREVIEW, VERCEL_GIT_PREVIOUS_SHA: '' }, diffing([]))).toBe(true);
    expect(shouldBuild({ ...PREVIEW, VERCEL_GIT_PREVIOUS_SHA: undefined }, diffing([]))).toBe(true);
    expect(shouldBuild({ ...PREVIEW, VERCEL_GIT_COMMIT_SHA: undefined }, diffing([]))).toBe(true);
    expect(shouldBuild({ ...PREVIEW, VERCEL_GIT_PREVIOUS_SHA: '--output=x' }, diffing([]))).toBe(true);
    expect(shouldBuild(PREVIEW, diffing(null))).toBe(true);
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
    const cwd = process.cwd();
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
    process.chdir(dir);
    try {
      expect(changedFiles(first, second)).toEqual(['src/b c.ts']);
      expect(changedFiles(second, third)).toEqual([]);
      expect(changedFiles('c'.repeat(40), third)).toBeNull();
    } finally {
      process.chdir(cwd);
    }
  });
});
