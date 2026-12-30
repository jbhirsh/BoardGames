// Shared by the write-up, tools and cards evals (#391): sign-in check,
// report writing and entry point. Each eval's header says what it grades;
// this module has no rules.

import { writeFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MAX_RETRIES } from '../api/_lib/claude.ts';
import type { z } from 'zod';
import { claudeSignIn } from './cli.ts';
import { formatTally, planClient, type Plan } from './plan.ts';
import { must } from '../shared/must.ts';

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * The run's client, or an exit code with the reason printed. With a `plan`,
 * it goes first, needing no API sign-in. Reading a model signs in up front,
 * before the federated token expires.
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
  return { client: planClient(plan.run, () => Promise.resolve(api), plan.tally), signIn: `the plan, then ${signIn}` };
}

/** Writes a run's report (to `path`, or to the test's `write`) as JSON. */
function writeReport(report: unknown, path: string, write?: (json: string) => void) {
  (write ?? ((json) => writeFileSync(path, json)))(`${JSON.stringify(report, null, 2)}\n`);
}

/** Ends a graded run: prints the plan's tally, writes the report, and returns the exit code. */
export function finishRun(
  run: { model: string; judge: string; summary: { ok: boolean }; results: unknown },
  path: string,
  { plan, writeResults }: { plan?: Plan; writeResults?: (json: string) => void },
): number {
  if (plan) console.log(`\n${formatTally(plan.tally)}`);
  writeReport({ generatedAt: new Date().toISOString(), ...run }, path, writeResults);
  return run.summary.ok ? 0 : 1;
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
  return must(sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]);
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
