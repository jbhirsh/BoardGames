// What the write-up eval and the tools eval share (#391): the
// sign-in check, the report's writing and the entry point that runs a `main`
// only when its file is executed. Each eval says in its own header what it
// grades; this module has no rule of its own.

import { writeFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MAX_RETRIES } from '../api/_lib/claude.ts';
import type { z } from 'zod';
import { claudeSignIn } from './cli.ts';
import { planClient, type Plan } from './plan.ts';

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * The client of a run, or the exit code with the reason printed. With a
 * `plan`, requests go to the owner's plan first (plan.ts) and to the API only
 * once it is at its limit; a machine with no API sign-in runs on the plan
 * alone. No key is passed: the SDK signs in from the environment, and keeps
 * the token for every call. Reading a model (no tokens) signs in first, so a
 * federated sign-in fails here, saying why, rather than in every game, and its
 * short-lived identity token is traded before it expires.
 */
export async function signedInClient(
  command: string,
  argv: string[],
  judgeModel: string,
  claude?: () => Anthropic,
  plan?: Plan,
): Promise<{ client: Anthropic; signIn: string } | 1> {
  if (argv.length > 0) {
    console.error(`npm run ${command} takes no arguments (got ${argv.join(' ')})`);
    return 1;
  }
  const signIn = claudeSignIn(process.env);
  if (!signIn) {
    if (plan) return { client: planClient(plan.run, undefined, plan.tally), signIn: 'the plan alone' };
    console.error('ANTHROPIC_API_KEY (or the workload identity variables) not set: export it or add it to .env.local.');
    return 1;
  }
  const api = claude?.() ?? new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES });
  try {
    await api.models.retrieve(judgeModel);
  } catch (err) {
    console.error(`Could not sign in to Claude (${signIn}): ${errorMessage(err)}`);
    return 1;
  }
  if (!plan) return { client: api, signIn };
  return { client: planClient(plan.run, async () => api, plan.tally), signIn: `the plan, then ${signIn}` };
}

/** Writes a run's report (to `path`, or to the test's `write`) as JSON. */
export function writeReport(report: unknown, path: string, write?: (json: string) => void) {
  (write ?? ((json) => writeFileSync(path, json)))(`${JSON.stringify(report, null, 2)}\n`);
}

/** Runs `main` as the file's own entry point, setting the exit code. */
export function exitWith(main: () => Promise<number>) {
  main().then(
    (code) => (process.exitCode = code),
    (err: unknown) => {
      console.error(errorMessage(err));
      process.exitCode = 1;
    },
  );
}

/** The judge's answer read in `shape`, or null when it isn't one. */
export function readJson<T extends z.ZodType>(shape: T, text: string): z.infer<T> | null {
  try {
    const parsed = shape.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The value at fraction `q` of `sorted`, nearest rank; 0 for none. */
function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
}

/** The median, 95th percentile and longest of some times in ms. */
export function latencyOf(times: readonly number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  return { p50: percentile(sorted, 0.5), p95: percentile(sorted, 0.95), max: sorted.at(-1) ?? 0 };
}

/** Runs `one` for each game in turn, a line each, and closes `rules` however it ends. */
export async function runEach<G extends { id: string }, R extends { ms: number; error: string | null }>(
  games: readonly G[],
  rules: { close(): void },
  heading: string,
  one: (game: G) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  try {
    console.log(heading);
    for (const game of games) {
      process.stdout.write(`${game.id} ... `);
      const result = await one(game);
      console.log(result.error ? 'error' : `${result.ms} ms`);
      results.push(result);
    }
  } finally {
    rules.close();
  }
  return results;
}
