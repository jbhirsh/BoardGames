// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changedFiles, fetchCommit, firstPushBase, isIgnorable, shouldBuild, type Deps } from './vercel-ignore.ts';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const PREVIEW = { VERCEL_ENV: 'preview', VERCEL_GIT_PREVIOUS_SHA: A, VERCEL_GIT_COMMIT_SHA: B };
const diffing = (files: string[] | null, base: string | null = A): Deps => ({
  diff: () => files,
  base: async () => base,
});

describe('isIgnorable', () => {
  it.each([
    'README.md',
    'CLAUDE.md',
    '.github/workflows/ci.yml',
    '.github/ci.json',
    '.github/workflows/e2e.yml',
    'docs/screenshots/home.png',
    'eval/golden-set.json',
    'e2e/admin.spec.ts',
    'e2e/readme.shots.ts',
    'e2e/visual.ts',
    'e2e/fixtures.ts',
    'e2e/games.ts',
    'e2e/coverage/crawl.ts',
    'playwright.config.ts',
    'test-fixtures/game-room.fixture.json',
    'test-fixtures/setupCards.ts',
    'scripts/gif.mjs',
    'scripts/gif-setup.ts',
    'scripts/gif-scenarios/polls.ts',
    'src/__tests__/helpers/rows.ts',
    'src/__tests__/foo.test.tsx',
    'scripts/vercel-ignore.test.ts',
    'api/_lib/thing.test.ts',
    'scripts/extract-rules-text.test.mjs',
  ])('ignores %s', (path) => expect(isIgnorable(path)).toBe(true));

  it.each([
    'src/App.tsx',
    '.github/workflows/smoke.yml',
    '.github/workflows/smoke-skipped.yml',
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
    'scripts/index-files.ts',
    'scripts/rulebook-sources.json',
    'public/robots.txt',
    'index.html',
    'patches/pdfjs.patch',
    'src/index.css',
    'data/seed.json',
  ])('does not ignore %s', (path) => expect(isIgnorable(path)).toBe(false));
});

// What a preview is built from: the app, the API, Vite's config and the build command's scripts.
describe('the build', () => {
  const ROOT = fileURLToPath(new URL('..', import.meta.url));
  const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}\/[^'"?]+)/g;
  const resolved = (from: string, to: string) => {
    const path = join(dirname(from), to);
    const asTs = path.replace(/\.js$/, '.ts');
    return [path, asTs, `${asTs}x`, `${path}.ts`, `${path}.tsx`, join(path, 'index.ts')].find(
      (file) => existsSync(join(ROOT, file)) && statSync(join(ROOT, file)).isFile(),
    );
  };

  it('imports no file that a preview skips', () => {
    const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')) as { buildCommand: string };
    const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    const run = vercel.buildCommand.replace(/npm run ([\w:-]+)/g, (_, name: string) => scripts[name]!);
    const commands = [...run.matchAll(/scripts\/[\w-]+\.ts/g)].map(([file]) => file);
    const sources = ['src', 'api'].flatMap((dir) =>
      readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
        .map((file) => join(dir, file))
        .filter(
          (file) =>
            /\.tsx?$/.test(file) &&
            !isIgnorable(file) &&
            !file.startsWith('api/_bundle') &&
            file !== 'src/setupTests.ts',
        ),
    );
    const seen = new Set([...sources, ...commands, 'vite.config.ts']);
    for (const file of seen) {
      if (!/\.(tsx?|mjs)$/.test(file)) continue;
      for (const [, to] of readFileSync(join(ROOT, file), 'utf8').matchAll(IMPORT)) {
        const next = resolved(file, to!);
        if (next) seen.add(next);
      }
    }
    expect(commands).toEqual(expect.arrayContaining(['scripts/check-blob-env.ts', 'scripts/db-migrate.ts']));
    expect(seen).toContain('e2e/fixtures/files.ts');
    expect(seen).toContain('scripts/index-files.ts');
    expect([...seen].filter(isIgnorable)).toEqual([]);
  });
});

describe('shouldBuild', () => {
  it('skips a push of only ignorable files, or of none', async () => {
    expect(await shouldBuild(PREVIEW, diffing(['README.md', 'e2e/home.spec.ts']))).toBe(false);
    expect(await shouldBuild(PREVIEW, diffing([]))).toBe(false);
  });

  it('builds when any file may reach the site', async () => {
    expect(await shouldBuild(PREVIEW, diffing(['README.md', 'src/App.tsx']))).toBe(true);
  });

  it('always builds production and anything that is not a preview', async () => {
    for (const VERCEL_ENV of ['production', 'development', undefined]) {
      expect(await shouldBuild({ ...PREVIEW, VERCEL_ENV }, diffing([]))).toBe(true);
    }
  });

  it('builds when it cannot tell: a bad sha, a git error', async () => {
    expect(await shouldBuild({ ...PREVIEW, VERCEL_GIT_COMMIT_SHA: undefined }, diffing([]))).toBe(true);
    expect(await shouldBuild({ ...PREVIEW, VERCEL_GIT_PREVIOUS_SHA: '--output=x' }, diffing([]))).toBe(true);
    expect(await shouldBuild(PREVIEW, diffing(null))).toBe(true);
  });

  it("compares a branch's first push with its base, and builds when there is none", async () => {
    const first = { ...PREVIEW, VERCEL_GIT_PREVIOUS_SHA: undefined };
    expect(await shouldBuild(first, diffing(['README.md']))).toBe(false);
    expect(await shouldBuild(first, diffing(['src/App.tsx']))).toBe(true);
    expect(await shouldBuild({ ...first, VERCEL_GIT_PREVIOUS_SHA: '' }, diffing(['README.md']))).toBe(false);
    expect(await shouldBuild(first, diffing([], null))).toBe(true);
  });

  it('does not look for a base when the branch has a previous deployment', async () => {
    const deps = { diff: () => [], base: async () => Promise.reject(new Error('asked')) } satisfies Deps;
    expect(await shouldBuild(PREVIEW, deps)).toBe(false);
  });
});

describe('firstPushBase', () => {
  afterEach(() => vi.unstubAllEnvs());

  const OWNER = { VERCEL_GIT_REPO_OWNER: 'jbhirsh', VERCEL_GIT_REPO_SLUG: 'BoardGames' };
  const answering = (body: unknown, ok = true) => {
    const urls: string[] = [];
    const fake = (async (url: string) => {
      urls.push(url);
      return { ok, json: async () => body };
    }) as unknown as typeof fetch;
    return { fake, urls };
  };

  it("reads the pull request's base commit from GitHub", async () => {
    const { fake, urls } = answering({ base: { sha: A } });
    // The fetch of that commit then fails offline, which is a null: it builds. git is pointed at a
    // folder that isn't there, so it never reaches GitHub.
    vi.stubEnv('GIT_CONFIG_COUNT', '1');
    vi.stubEnv('GIT_CONFIG_KEY_0', 'url./nonexistent/.insteadOf');
    vi.stubEnv('GIT_CONFIG_VALUE_0', 'https://github.com/');
    expect(await firstPushBase({ ...OWNER, VERCEL_GIT_PULL_REQUEST_ID: '431' }, fake)).toBeNull();
    expect(urls).toEqual(['https://api.github.com/repos/jbhirsh/BoardGames/pulls/431']);
  });

  it.each([
    ['an answer that is not ok', { base: { sha: A } }, false],
    ['no base', {}, true],
    ['a base with no commit', { base: { sha: 'main' } }, true],
    ['a body that is not an object', null, true],
  ])('has no base for %s', async (_name, body, ok) => {
    expect(await firstPushBase({ ...OWNER, VERCEL_GIT_PULL_REQUEST_ID: '1' }, answering(body, ok).fake)).toBeNull();
  });

  it('has no base when GitHub is unreachable or the names are not safe', async () => {
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await firstPushBase({ ...OWNER, VERCEL_GIT_PULL_REQUEST_ID: '1' }, down)).toBeNull();
    expect(await firstPushBase({ VERCEL_GIT_PULL_REQUEST_ID: '1' })).toBeNull();
    expect(await firstPushBase({ ...OWNER, VERCEL_GIT_REPO_SLUG: 'a b;c' })).toBeNull();
    expect(await firstPushBase({ ...OWNER, VERCEL_GIT_PULL_REQUEST_ID: '1/../x' })).toBeNull();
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
