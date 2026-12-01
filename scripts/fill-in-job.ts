// What the fill-in run's jobs share (.github/workflows/fill-in.yml, #391):
// the line a job ends with, which the workflow puts in the name of its last
// step, "Result: …", and the site reads back (api/_lib/github.ts,
// RESULT_PREFIX). Imports only what Node loads as it stands.

import { appendFileSync } from 'node:fs';
import type { Env } from '../api/_db/connection.ts';
import { oneLine } from '../api/_lib/github.ts';

/** What a job came to: whether it did its work, and its one line. */
export interface Outcome {
  ok: boolean;
  line: string;
}

/** "3 sections", "1 tool": a count and its noun. */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The line a step's output carries: one line, as the site reads it. */
const outputLine = (line: string) => oneLine(line) ?? 'No result';

/** Where the job's result goes: the step's output file (`GITHUB_OUTPUT`) as `summary`, and the log. */
export function writeResult(env: Env, line: string): void {
  const text = outputLine(line);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `summary=${text}\n`);
  console.log(text);
}
