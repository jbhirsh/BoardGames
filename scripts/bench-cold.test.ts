// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What bench-cold.ts passes spawnSync, and the part of its answer it reads. */
type Spawn = (
  command: string,
  args: string[],
  options: { cwd: string; env: Record<string, string | undefined>; stdio: string },
) => { status: number | null };
const spawnSync = vi.fn<Spawn>();
vi.mock('node:child_process', () => ({ spawnSync }));

const { BENCH_CONFIG, BENCH_DB, PROJECT, VERCEL_CLI, benchConfig, build, buildEnv, driverPath, run, vercelDirProblem } =
  await import('./bench-cold.ts');

const VERCEL_JSON = '{"buildCommand": "npm run build", "functions": {"api/graphql.ts": {"maxDuration": 60}}}';
const INSTALLED = '{"lockfileVersion": 3, "packages": {}}';

let base: string;
let root: string;
let vercel: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'bench-cold-'));
  root = path.join(base, 'app');
  vercel = path.join(root, '.vercel');
  mkdirSync(root);
  writeFileSync(path.join(root, 'vercel.json'), VERCEL_JSON);
  mkdirSync(path.join(root, 'node_modules'));
  writeFileSync(path.join(root, 'node_modules', '.package-lock.json'), INSTALLED);
  spawnSync.mockReturnValue({ status: 0 });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
  spawnSync.mockReset();
  vi.restoreAllMocks();
});

/** A file under the app's checkout. */
function put(file: string, text = '') {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
}

/** A jbhirsh/ci checkout with the driver, at `dir`; its run.ts. */
function ciCheckout(dir: string) {
  const driver = path.join(dir, 'probe', 'node', 'run.ts');
  mkdirSync(path.dirname(driver), { recursive: true });
  writeFileSync(driver, '');
  return driver;
}

describe('vercelDirProblem', () => {
  it('allows no .vercel, an empty one, and its own link', () => {
    expect(vercelDirProblem(vercel)).toBeNull();
    mkdirSync(vercel);
    expect(vercelDirProblem(vercel)).toBeNull();
    put('.vercel/project.json', JSON.stringify(PROJECT));
    put('.vercel/output/functions/api/graphql.func/.env.local');
    expect(vercelDirProblem(vercel)).toBeNull();
  });

  it('refuses any .env file `vercel pull` writes, naming it, even beside its own link', () => {
    put('.vercel/project.json', JSON.stringify(PROJECT));
    put('.vercel/.env.preview.local', 'TURSO_DATABASE_URL=libsql://x');
    expect(vercelDirProblem(vercel)).toBe(
      ".vercel/.env.preview.local holds a deployment's variables (`vercel pull` writes them), which `vercel build` would load: delete it, or move .vercel aside, to bench",
    );
  });

  it('refuses a real project link, a repo link, and a link it cannot read', () => {
    put('.vercel/project.json', '{"projectId":"prj_real","orgId":"team_real"}');
    expect(vercelDirProblem(vercel)).toBe(
      '.vercel/project.json links a real Vercel project: move .vercel aside to bench',
    );
    put('.vercel/project.json', 'not json');
    expect(vercelDirProblem(vercel)).toMatch(/project.json links a real Vercel project/);
    rmSync(path.join(vercel, 'project.json'));
    put('.vercel/repo.json', '{}');
    expect(vercelDirProblem(vercel)).toBe('.vercel/repo.json links a real Vercel project: move .vercel aside to bench');
  });
});

describe('buildEnv', () => {
  it('builds as development on the bench database, with every real database, DSN and telemetry off', () => {
    const env = buildEnv(
      {
        PATH: '/bin',
        VERCEL_ENV: 'production',
        TURSO_DATABASE_URL: 'libsql://real',
        TURSO_AUTH_TOKEN: 't',
        SENTRY_DSN: 'https://k@sentry.example/1',
        SENTRY_AUTH_TOKEN: 's',
        VERCEL_ORG_ID: 'team_real',
        VERCEL_PROJECT_ID: 'prj_real',
        VERCEL_TOKEN: 'v',
      },
      '/x/bench.db',
    );
    expect(env).toEqual({
      PATH: '/bin',
      VERCEL_ENV: 'development',
      DEV_DB_PATH: '/x/bench.db',
      TURSO_DATABASE_URL: '',
      TURSO_AUTH_TOKEN: '',
      SENTRY_DSN: '',
      SENTRY_AUTH_TOKEN: '',
      VERCEL_ORG_ID: '',
      VERCEL_PROJECT_ID: '',
      VERCEL_TOKEN: '',
      VERCEL_TELEMETRY_DISABLED: '1',
      SENTRY_BUILD_PLUGIN: 'off',
    });
  });

  it('sets the names empty rather than leaving them out, so .env.local cannot fill them', () => {
    const env = buildEnv({}, 'b.db');
    for (const name of ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'SENTRY_DSN']) {
      expect(Object.hasOwn(env, name)).toBe(true);
      expect(env[name]).toBe('');
    }
  });
});

describe('benchConfig', () => {
  it("skips the function's install, keeping the rest of vercel.json", () => {
    expect(JSON.parse(benchConfig(VERCEL_JSON))).toEqual({
      buildCommand: 'npm run build',
      functions: { 'api/graphql.ts': { maxDuration: 60, installCommand: '' } },
    });
  });

  it('adds the function when vercel.json names none', () => {
    expect(JSON.parse(benchConfig('{"framework": "vite"}'))).toEqual({
      framework: 'vite',
      functions: { 'api/graphql.ts': { installCommand: '' } },
    });
  });
});

describe('build', () => {
  it('writes its own link, starts the database afresh and runs the pinned CLI offline', () => {
    put(BENCH_DB, 'old');
    put(`${BENCH_DB}-wal`, 'old');
    spawnSync.mockImplementation(() => {
      expect(existsSync(path.join(root, BENCH_DB))).toBe(false);
      expect(existsSync(path.join(root, `${BENCH_DB}-wal`))).toBe(false);
      return { status: 0 };
    });
    build(root, { PATH: '/bin' });
    expect(JSON.parse(readFileSync(path.join(vercel, 'project.json'), 'utf8'))).toEqual(PROJECT);
    expect(PROJECT.settings.installCommand).toBe('');
    expect(readFileSync(path.join(root, BENCH_CONFIG), 'utf8')).toBe(benchConfig(VERCEL_JSON));
    expect(spawnSync).toHaveBeenCalledTimes(1);
    const [command, args, options] = spawnSync.mock.calls[0];
    expect(command).toBe('npx');
    expect(args).toEqual(['--yes', VERCEL_CLI, 'build', '--yes', '--local-config', BENCH_CONFIG]);
    expect(options).toMatchObject({ cwd: root, stdio: 'inherit' });
    expect(options.env).toEqual(buildEnv({ PATH: '/bin' }, path.join(root, BENCH_DB)));
  });

  it('pins the CLI to an exact version', () => {
    expect(VERCEL_CLI).toMatch(/^vercel@\d+\.\d+\.\d+$/);
  });

  it('fails when the build installed packages after all', () => {
    spawnSync.mockImplementation(() => {
      writeFileSync(path.join(root, 'node_modules', '.package-lock.json'), '{"rewritten": true}');
      return { status: 0 };
    });
    expect(() => build(root, {})).toThrow(
      'vercel build installed packages; the install skip no longer applies at this CLI version',
    );
  });

  it('says the build failed, by its exit code or a signal', () => {
    spawnSync.mockReturnValue({ status: 2 });
    expect(() => build(root, {})).toThrow('vercel build failed (exit 2): its output is above');
    spawnSync.mockReturnValue({ status: null });
    expect(() => build(root, {})).toThrow('vercel build failed (exit by a signal)');
  });

  it('builds in a checkout with no node_modules, as long as it installs none', () => {
    rmSync(path.join(root, 'node_modules'), { recursive: true });
    expect(() => build(root, {})).not.toThrow();
  });

  it('builds nothing in a .vercel holding a real link, and leaves it as it was', () => {
    put('.vercel/project.json', '{"projectId":"prj_real"}');
    expect(() => build(root, {})).toThrow('links a real Vercel project');
    expect(spawnSync).not.toHaveBeenCalled();
    expect(readFileSync(path.join(vercel, 'project.json'), 'utf8')).toBe('{"projectId":"prj_real"}');
  });
});

describe('driverPath', () => {
  it('finds the driver in ../ci, or in the clone CI_TOOLING_DIR names', () => {
    const beside = ciCheckout(path.join(base, 'ci'));
    expect(driverPath(root, {})).toBe(beside);
    const elsewhere = ciCheckout(path.join(base, 'other'));
    expect(driverPath(root, { CI_TOOLING_DIR: path.join(base, 'other') })).toBe(elsewhere);
  });

  it('says how to get one when there is none', () => {
    expect(() => driverPath(root, {})).toThrow(
      `there's no jbhirsh/ci checkout with probe/node/run.ts beside this one: \`git clone https://github.com/jbhirsh/ci ${path.join(base, 'ci')}\``,
    );
    expect(() => driverPath(root, { CI_TOOLING_DIR: path.join(base, 'nope') })).toThrow(
      `CI_TOOLING_DIR names ${path.join(base, 'nope')}, which has no probe/node/run.ts`,
    );
  });
});

describe('run', () => {
  it('builds, then runs the driver on this checkout with the bench database', () => {
    const driver = ciCheckout(path.join(base, 'ci'));
    expect(run([], { PATH: '/bin', SENTRY_DSN: 'kept for the driver, which passes it on to no run' }, root)).toBe(0);
    expect(spawnSync).toHaveBeenCalledTimes(2);
    const [command, args, options] = spawnSync.mock.calls[1];
    expect(command).toBe(process.execPath);
    expect(args).toEqual([driver]);
    expect(options.cwd).toBe(root);
    expect(options.env).toMatchObject({ PATH: '/bin', APP_ROOT: root, DEV_DB_PATH: path.join(root, BENCH_DB) });
  });

  it("returns the driver's exit code, and 1 for one a signal ended", () => {
    ciCheckout(path.join(base, 'ci'));
    spawnSync.mockReturnValueOnce({ status: 0 }).mockReturnValueOnce({ status: 1 });
    expect(run([], {}, root)).toBe(1);
    spawnSync.mockReturnValueOnce({ status: 0 }).mockReturnValueOnce({ status: null });
    expect(run([], {}, root)).toBe(1);
  });

  it('only builds with --build-only, needing no checkout of jbhirsh/ci', () => {
    expect(run(['--build-only'], {}, root)).toBe(0);
    expect(spawnSync).toHaveBeenCalledTimes(1);
    expect(spawnSync.mock.calls[0][0]).toBe('npx');
  });

  it('refuses before building when there is no driver, or the build fails, saying why', () => {
    expect(run([], {}, root)).toBe(1);
    expect(spawnSync).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^bench:cold: there's no jbhirsh\/ci checkout/));
    ciCheckout(path.join(base, 'ci'));
    spawnSync.mockReturnValue({ status: 1 });
    expect(run([], {}, root)).toBe(1);
    expect(spawnSync).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith('bench:cold: vercel build failed (exit 1): its output is above');
  });
});
