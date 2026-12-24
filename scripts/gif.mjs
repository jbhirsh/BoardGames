// `npm run pr-gif -- <scenario.ts> [options]`: before/after PR GIFs via
// jbhirsh/ci's tool (gif/cli.ts). Settings: .github/ci.json's `gif` key.
// Scenarios are in scripts/gif-scenarios/, setup in scripts/gif-setup.ts,
// shapes in scripts/gif-types.ts, copied so checks pass without ../ci
// (ci's gif/selftest.ts catches drift). Runs only when executed; importing
// runs nothing.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Runs git, its output shown; says whether it worked.
 *
 * @param {string[]} args
 * @returns {boolean}
 */
function git(args) {
  return spawnSync('git', args, { stdio: 'inherit' }).status === 0;
}

/**
 * Fetches the tool if need be and runs it.
 *
 * @param {string[]} args What followed `npm run pr-gif --`.
 * @param {Record<string, string | undefined>} env CI_TOOLING_DIR, and what the tool is handed.
 * @returns {number} The tool's exit code, or 1 if it couldn't run.
 */
export function main(args, env = process.env) {
  // Runs ../ci (cloned or fast-forwarded, stale if that fails), or CI_TOOLING_DIR
  // as it is. Never from node_modules, where Node won't strip types. Needs Node
  // 22.18+ (.nvmrc: 24).
  const given = env.CI_TOOLING_DIR;
  const tooling = given ? path.resolve(given) : path.resolve(root, '..', 'ci');
  if (!given) {
    if (existsSync(path.join(tooling, '.git'))) {
      if (!git(['-C', tooling, 'pull', '--ff-only', '--quiet'])) {
        console.warn(`gif: couldn't update ${tooling}; running it as it is`);
      }
    } else if (!git(['clone', '--quiet', 'https://github.com/jbhirsh/ci', tooling])) {
      console.error(`gif: couldn't clone jbhirsh/ci into ${tooling}`);
      return 1;
    }
  }
  // ci dropped gif/cli.mjs (jbhirsh/ci#180), so cli.ts runs. An older clone
  // with cli.mjs runs that, as its cli.ts does nothing alone. A clone with
  // neither is reported by cli.mjs's path.
  const mjs = path.join(tooling, 'gif', 'cli.mjs');
  const ts = path.join(tooling, 'gif', 'cli.ts');
  const cli = !existsSync(mjs) && existsSync(ts) ? ts : mjs;
  if (!existsSync(cli)) {
    console.error(`gif: ${cli} isn't there: is ${tooling} a clone of jbhirsh/ci?`);
    return 1;
  }
  const result = spawnSync(process.execPath, [cli, ...args], {
    stdio: 'inherit',
    env: { ...env, APP_ROOT: root },
  });
  return result.status ?? 1;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
