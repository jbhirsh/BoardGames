// `npm run bench:cold`: the API's cold start, measured on demand (#368).
// It builds the API as Vercel deploys it, then runs jbhirsh/ci's node driver
// (probe/node) on the built function: nine fresh processes each serving one
// games request, read from their own Server-Timing, and three profiled
// load-only runs naming the slowest imports. The driver's settings are the
// `probe-node` key of .github/ci.json; probe/node/run.ts in jbhirsh/ci says
// what it does with them.
//
// The build is Vercel's own, `vercel build`, offline and with no token:
//   - .vercel/project.json is written with made-up ids and a `settings`
//     object (the framework, production's Node version, and no install
//     command): with ids alone the CLI asks Vercel for the project's
//     settings.
//   - It installs nothing: the checkout's own `npm ci` has. `vercel build`
//     would run an install of its own twice, for the project and for the
//     function, which under another npm than the checkout's rewrites
//     package-lock.json and node_modules and runs the install scripts. The
//     project's is skipped by the settings' empty `installCommand`, the
//     function's by the same in its `functions` entry, in a copy of
//     vercel.json the build reads instead (BENCH_CONFIG, `--local-config`).
//     A CLI that installs all the same fails the bench, as
//     node_modules/.package-lock.json changed.
//   - The CLI is pinned exactly (VERCEL_CLI) and run through npx, rather than
//     a devDependency every job would install.
//   - vercel.json's whole buildCommand runs with VERCEL_ENV=development and
//     DEV_DB_PATH on the bench's own database (BENCH_DB): the sign-in check
//     says "not a deploy", the migration migrates that file, and bgg-refresh
//     skips. TURSO_* and the Sentry settings are set to empty strings, not
//     left unset, as db:migrate reads .env.local with --env-file-if-exists,
//     which fills only a name that's unset; so are Vercel's link and token
//     names. Vercel's telemetry is off, and Sentry's build plugin is off
//     altogether (SENTRY_BUILD_PLUGIN, read by vite.config.ts): it would
//     otherwise read a token from .env.sentry-build-plugin, whatever the
//     environment says, and upload the maps.
//
// Safe on a laptop: it refuses to build when .vercel/ holds a real project
// link (one `vercel link` wrote) or any .env.* file (`vercel pull` writes a
// deployment's variables there, a preview's Turso URL and token among them,
// and `vercel build` loads them). The repo root's .env.local is allowed. The
// database's own environment check (api/_db/environment.ts) refuses a
// preview's or production's database anyway.
//
// The runs get only DEV_DB_PATH (the driver passes on nothing but the names
// `probe-node.env` lists), so they send nothing to Sentry, and with no
// VERCEL_ENV they don't load Sentry's profiler (api/_lib/sentry.ts), which
// production and previews do.
//
// Locally it runs the driver from a checkout of jbhirsh/ci beside this one,
// ../ci (CI_TOOLING_DIR names another), as it is, and says so if there's
// none. CI (bench.yml) runs only the build here (`--build-only`), then the
// driver's own action, jbhirsh/ci/probe/node@main.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type Env = Record<string, string | undefined>;

/** The Vercel CLI the build runs, pinned exactly. */
export const VERCEL_CLI = 'vercel@68.0.0';

/** The link `vercel build` needs offline: made-up ids, and the project's settings. */
export const PROJECT = {
  projectId: 'prj_bench_cold_offline',
  orgId: 'team_bench_cold_offline',
  settings: { framework: 'vite', nodeVersion: '24.x', installCommand: '' },
};

/** The copy of vercel.json the build reads: the function's install skipped too. */
export const BENCH_CONFIG = '.vercel/bench.vercel.json';

/** The bench's own database, in .vercel/ (ignored, as `*.db` is), made afresh each run. */
export const BENCH_DB = '.vercel/bench.db';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Why `.vercel/` (at `dir`) can't be built in, or null: a project link that
 * isn't this script's own, or any `.env*` file.
 */
export function vercelDirProblem(dir: string): string | null {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir);
  const envFile = files.find((file) => file.startsWith('.env'));
  if (envFile) {
    return `.vercel/${envFile} holds a deployment's variables (\`vercel pull\` writes them), which \`vercel build\` would load: delete it, or move .vercel aside, to bench`;
  }
  if (files.includes('repo.json')) {
    return '.vercel/repo.json links a real Vercel project: move .vercel aside to bench';
  }
  if (files.includes('project.json')) {
    let projectId: unknown;
    try {
      projectId = (JSON.parse(readFileSync(path.join(dir, 'project.json'), 'utf8')) as { projectId?: unknown })
        .projectId;
    } catch {
      projectId = undefined;
    }
    if (projectId !== PROJECT.projectId) {
      return '.vercel/project.json links a real Vercel project: move .vercel aside to bench';
    }
  }
  return null;
}

/** The build's environment: `env`, with the settings that keep it offline and on the bench's database. */
export function buildEnv(env: Env, db: string): Env {
  return {
    ...env,
    VERCEL_ENV: 'development',
    DEV_DB_PATH: db,
    TURSO_DATABASE_URL: '',
    TURSO_AUTH_TOKEN: '',
    SENTRY_DSN: '',
    SENTRY_AUTH_TOKEN: '',
    // No link or token of a real project, whatever the shell holds.
    VERCEL_ORG_ID: '',
    VERCEL_PROJECT_ID: '',
    VERCEL_TOKEN: '',
    VERCEL_TELEMETRY_DISABLED: '1',
    // vite.config.ts turns Sentry's build plugin off: no upload, release or telemetry.
    SENTRY_BUILD_PLUGIN: 'off',
  };
}

/** `vercelJson` (vercel.json's text) with the function's install skipped. */
export function benchConfig(vercelJson: string): string {
  const config = JSON.parse(vercelJson) as { functions?: Record<string, Record<string, unknown>> };
  const functions = config.functions ?? {};
  functions['api/graphql.ts'] = { ...functions['api/graphql.ts'], installCommand: '' };
  return `${JSON.stringify({ ...config, functions }, null, 2)}\n`;
}

/** What npm last installed in `root`'s node_modules, or null when it has none. */
function installed(root: string): string | null {
  const file = path.join(root, 'node_modules', '.package-lock.json');
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

/** Builds the API with `vercel build` at `root`; throws, saying why, when it can't or fails. */
export function build(root: string, env: Env): void {
  const dir = path.join(root, '.vercel');
  const problem = vercelDirProblem(dir);
  if (problem) throw new Error(problem);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'project.json'), `${JSON.stringify(PROJECT, null, 2)}\n`);
  writeFileSync(path.join(root, BENCH_CONFIG), benchConfig(readFileSync(path.join(root, 'vercel.json'), 'utf8')));
  const db = path.join(root, BENCH_DB);
  for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(`${db}${suffix}`, { force: true });
  const before = installed(root);
  const { status } = spawnSync('npx', ['--yes', VERCEL_CLI, 'build', '--yes', '--local-config', BENCH_CONFIG], {
    cwd: root,
    env: buildEnv(env, db),
    stdio: 'inherit',
  });
  if (installed(root) !== before) {
    throw new Error('vercel build installed packages; the install skip no longer applies at this CLI version');
  }
  if (status !== 0) throw new Error(`vercel build failed (exit ${status ?? 'by a signal'}): its output is above`);
}

/**
 * The driver in the jbhirsh/ci checkout CI_TOOLING_DIR names, else ../ci;
 * throws, saying what to do, when it isn't there.
 */
export function driverPath(root: string, env: Env): string {
  const given = env.CI_TOOLING_DIR;
  const tooling = given ? path.resolve(given) : path.resolve(root, '..', 'ci');
  const driver = path.join(tooling, 'probe', 'node', 'run.ts');
  if (existsSync(driver)) return driver;
  throw new Error(
    given
      ? `CI_TOOLING_DIR names ${tooling}, which has no probe/node/run.ts: point it at a clone of jbhirsh/ci's main`
      : `there's no jbhirsh/ci checkout with probe/node/run.ts beside this one: \`git clone https://github.com/jbhirsh/ci ${tooling}\` (or \`git -C ${tooling} pull\`), or set CI_TOOLING_DIR to a clone`,
  );
}

/** Runs the driver on the built function, with the bench's database; its exit code. */
export function probe(root: string, env: Env, driver: string): number {
  return (
    spawnSync(process.execPath, [driver], {
      cwd: root,
      env: { ...env, APP_ROOT: root, DEV_DB_PATH: path.join(root, BENCH_DB) },
      stdio: 'inherit',
    }).status ?? 1
  );
}

/**
 * The command: builds, then probes unless `--build-only` (the driver found
 * first, so a missing one doesn't wait for the build); its exit code.
 */
export function run(args: string[], env: Env = process.env, root: string = ROOT): number {
  try {
    const driver = args.includes('--build-only') ? null : driverPath(root, env);
    build(root, env);
    return driver === null ? 0 : probe(root, env, driver);
  } catch (error) {
    console.error(`bench:cold: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = run(process.argv.slice(2));
}
