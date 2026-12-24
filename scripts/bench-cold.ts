// `npm run bench:cold` measures the API's cold start (#368). It builds as
// Vercel deploys, then runs jbhirsh/ci's probe/node driver: nine fresh games
// requests and three profiled loads. Safe on laptops: it refuses real Vercel
// links and .env.* files. Locally it uses ../ci (or CI_TOOLING_DIR). CI's
// bench.yml runs `--build-only`, then probe/node itself.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type Env = Record<string, string | undefined>;

/** The Vercel CLI the build runs, pinned exactly. */
export const VERCEL_CLI = 'vercel@68.0.0';

/** The link `vercel build` needs offline: made-up ids, and settings, without which the CLI asks Vercel for them. */
export const PROJECT = {
  projectId: 'prj_bench_cold_offline',
  orgId: 'team_bench_cold_offline',
  settings: { framework: 'vite', nodeVersion: '24.x', installCommand: '' },
};

/**
 * The copy of vercel.json the build reads, skipping the function's install
 * (PROJECT skips the project's). `npm ci` already ran, and another npm would
 * rewrite package-lock.json and node_modules.
 */
export const BENCH_CONFIG = '.vercel/bench.vercel.json';

/** The bench's own database, in .vercel/ (ignored, as `*.db` is), made afresh each run. */
export const BENCH_DB = '.vercel/bench.db';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Why `.vercel/` at `dir` blocks building, or null: a foreign project link
 * or `.env*` file.
 */
export function vercelDirProblem(dir: string): string | null {
  // `vercel pull` writes deployment variables, a preview's Turso token included, into .env.* files that
  // `vercel build` loads. The root .env.local is allowed. api/_db/environment.ts refuses preview or
  // production databases anyway.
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
    // VERCEL_ENV=development makes the sign-in check and bgg-refresh skip; migrations go to the bench's database.
    // TURSO_*, Sentry and Vercel names are empty, not unset, or db:migrate fills them from .env.local. Sentry's
    // plugin is off, lest it upload maps.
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
  // A changed .package-lock.json fails the bench. The CLI is pinned, run via npx, not a devDependency.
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
  // The driver's settings are .github/ci.json's `probe-node` key (probe/node/run.ts).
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
      // Runs get only DEV_DB_PATH (the driver passes only `probe-node.env` names), so send nothing to Sentry.
      env: { ...env, APP_ROOT: root, DEV_DB_PATH: path.join(root, BENCH_DB) },
      stdio: 'inherit',
    }).status ?? 1
  );
}

/**
 * Builds, then probes unless `--build-only`; finds the driver first.
 * Returns the exit code.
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
