// RAG evaluation harness for the AI rules assistant (GitHub issue #23).
//
// Runs every entry of a golden set through the real ask-a-question pipeline
// (eval/ask.ts, on api/_lib/rulesAssistant.ts) once, as production asks it
// (no temperature), grades each answer (judge entries by Claude,
// eval/judge.ts), prints a scorecard, writes eval/results.json, and exits
// nonzero when the pass rate falls below the threshold. An entry whose call
// or judge failed is an error, counted apart from a fail. One run is the
// owner's decision: an entry that fails by chance is a question to sharpen.
//
// Usage:
//   npm run eval                                       # eval/golden-set.json, threshold 0.9
//   npm run eval -- --file path/to/set.json --threshold 0.8
//
// Claude is the owner's plan first (plan.ts). The API, for the answers and the
// judge alike once the plan is at its limit, is signed in from the
// environment or .env.local at the repo root: the eval's own
// ANTHROPIC_API_KEY locally, or in CI workload identity federation
// (eval.yml), with no key. One client serves the whole run, as a federated
// sign-in trades the job's token once: the Console refuses the same token
// twice. It also needs the rules text's database: the preview database's,
// read with a read-only token (TURSO_DATABASE_URL and TURSO_READ_TOKEN,
// eval/rulesDb.ts), or DEV_DB_PATH. It first checks that every entry's
// `sourceQuote` is in that text word for word (eval/quotes.ts), and fails
// before any model call if not.
//
// The run happens only when this file is executed (`node eval/run-eval.ts`);
// importing it, as its test does, runs nothing.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { isAbsolute, resolve } from 'path';
import { fileURLToPath } from 'url';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MAX_RETRIES } from '../api/_lib/claude.ts';
import { assembleRulesText, RULES_ASSISTANT_MODEL } from '../api/_lib/rulesAssistant.ts';
import type { RulesTextReader } from '../api/_lib/rulesAssistant.ts';
import { askRulesAssistant } from './ask.ts';
import {
  buildJudgePrompt,
  formatScorecard,
  gradeAnswer,
  parseGoldenSet,
  readJudgeVerdict,
  summarize,
} from './grading.ts';
import type { EntryResult, GoldenEntry, GoldenSet, Graded } from './grading.ts';
import { JUDGE_MODEL, judgeAnswer } from './judge.ts';
import { claudeSignIn, parseCliArgs, parseEnvFile } from './cli.ts';
import type { TokenUsage } from '../api/_lib/spend.ts';
import { quoteProblems } from './quotes.ts';
import { openRulesText } from './rulesDb.ts';
import { formatTally, onThePlan, planClient, type Plan } from './plan.ts';

const RESULTS_PATH = fileURLToPath(new URL('./results.json', import.meta.url));

/** The answers' tokens in one line, so a run says what it cost and whether the cache was read. */
export function formatUsage(u: TokenUsage): string {
  const prompt = u.input + u.cacheWrite + u.cacheRead;
  const cached = prompt === 0 ? 0 : Math.round((u.cacheRead / prompt) * 100);
  return `Answers' tokens: ${u.input} input, ${u.cacheWrite} cache write, ${u.cacheRead} cache read (${cached}% of the prompt), ${u.output} output`;
}

/** The total tokens of the answers as a job-summary line, so a run's cost reads from the run's page (#356). */
export function usageSummary(u: TokenUsage): string {
  const total = u.input + u.cacheWrite + u.cacheRead + u.output;
  return `### Rules eval tokens\n\n${total.toLocaleString('en-US')} tokens in all. ${formatUsage(u)}\n`;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Loads .env.local from the current directory without overriding existing env vars. */
function loadDotEnvLocal(): void {
  const envPath = resolve(process.cwd(), '.env.local');
  if (!existsSync(envPath)) {
    return;
  }
  const parsed = parseEnvFile(readFileSync(envPath, 'utf-8'));
  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function loadGoldenSet(path: string): GoldenSet | null {
  try {
    return parseGoldenSet(JSON.parse(readFileSync(path, 'utf-8')));
  } catch (err) {
    console.error(`Failed to load golden set from ${path}: ${errorMessage(err)}`);
    return null;
  }
}

/** One run of one entry: the assistant's answer, graded (by the judge for judge entries). */
async function gradeEntry(
  claude: Anthropic,
  entry: GoldenEntry,
  reader: RulesTextReader,
  onUsage: (usage: TokenUsage) => void,
): Promise<Graded> {
  let answer = '';
  try {
    answer = await askRulesAssistant(claude, {
      slug: entry.game,
      parts: entry.parts,
      reader,
      message: entry.question,
      onUsage,
    });
  } catch (err) {
    return { answer, passed: false, reason: `error: ${errorMessage(err)}`, error: true };
  }
  let judgeReply: string | undefined;
  if (entry.matchType === 'judge') {
    try {
      const rules = await assembleRulesText(reader, entry.game, entry.parts);
      judgeReply = await judgeAnswer(
        claude,
        buildJudgePrompt(entry.question, entry.expected, answer, rules, entry.notes),
      );
    } catch (err) {
      return { answer, passed: false, reason: `judge error: ${errorMessage(err)}`, error: true };
    }
    if (readJudgeVerdict(judgeReply) === null) {
      return {
        answer,
        passed: false,
        reason: `judge error: not a verdict: "${judgeReply.slice(0, 120)}"`,
        error: true,
      };
    }
  }
  return { answer, ...gradeAnswer(entry, answer, judgeReply), error: false };
}

/** What a run reaches outside itself: where the rules text is read from. */
export interface EvalDeps {
  openRulesText?: typeof openRulesText;
  /** Set for a run of the file itself: answer on the owner's plan (plan.ts). */
  plan?: Plan;
}

/** One eval run over the given command-line arguments; resolves to the exit code. */
export async function main(argv: string[], deps: EvalDeps = {}): Promise<number> {
  const options = parseCliArgs(argv);
  loadDotEnvLocal();

  const signIn = claudeSignIn(process.env);
  if (!signIn && !deps.plan) {
    console.error(
      'ANTHROPIC_API_KEY (or the workload identity variables) not set. Export it or add it to .env.local at the repo root.',
    );
    return 1;
  }

  const goldenPath = isAbsolute(options.file) ? options.file : `${process.cwd()}/${options.file}`;
  const golden = loadGoldenSet(goldenPath);
  if (golden === null) {
    return 1;
  }

  const rules = await (deps.openRulesText ?? openRulesText)(process.env);
  try {
    return await grade(options, golden, goldenPath, signIn, rules.reader, deps.plan);
  } finally {
    rules.close();
  }
}

/** The eval proper, over a golden set and the rules text it reads: the quote check, then each entry. */
async function grade(
  options: ReturnType<typeof parseCliArgs>,
  golden: GoldenSet,
  goldenPath: string,
  signIn: ReturnType<typeof claudeSignIn>,
  reader: RulesTextReader,
  plan?: Plan,
): Promise<number> {
  const quotes = await quoteProblems(golden.entries, reader);
  if (quotes.length > 0) {
    console.error(`The golden set's quotes are not in the rules text:\n${quotes.map((q) => `  ${q}`).join('\n')}`);
    return 1;
  }

  console.log(`Golden set: ${goldenPath} (status: ${golden.status}, ${golden.entries.length} entries)`);
  console.log(
    `Model: ${RULES_ASSISTANT_MODEL}, judge ${JUDGE_MODEL} (${plan ? 'the plan first' : `signed in by ${signIn}`}), pass threshold ${options.threshold}`,
  );

  // No key passed: the SDK signs in from the environment, by the key or by
  // workload identity, and keeps the token it gets for every call, the
  // answers' and the judge's.
  const api = signIn ? new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES }) : null;
  // Sign in now, before any answer: a federated sign-in trades the job's
  // identity token, which lasts only minutes, and a run whose plan reaches its
  // limit needs the API later. Reading the judge's model (no tokens, no cost)
  // makes the trade; a failure here stops the run, saying why, rather than
  // turning every entry into an error.
  try {
    await api?.models.retrieve(JUDGE_MODEL);
  } catch (err) {
    console.error(`Could not sign in to Claude (${signIn}): ${errorMessage(err)}`);
    return 1;
  }
  const claude = plan ? planClient(plan.run, async () => api, plan.tally) : (api as Anthropic);
  const results: EntryResult[] = [];
  const used: TokenUsage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  const addUsage = (u: TokenUsage) => {
    used.input += u.input;
    used.cacheWrite += u.cacheWrite;
    used.cacheRead += u.cacheRead;
    used.output += u.output;
  };

  for (const [index, entry] of golden.entries.entries()) {
    process.stdout.write(`[${index + 1}/${golden.entries.length}] ${entry.id} (${entry.matchType}) ... `);
    const graded = await gradeEntry(claude, entry, reader, addUsage);
    console.log(graded.passed ? 'pass' : 'FAIL');
    results.push({
      id: entry.id,
      game: entry.game,
      question: entry.question,
      expected: entry.expected,
      matchType: entry.matchType,
      ...graded,
    });
  }

  const summary = summarize(results, options.threshold);
  console.log(`\n${formatScorecard(summary, results)}`);
  // On the plan, the answers' tokens hold Claude Code's own prompt too, so the tally, which says who
  // paid, is the line a run prints.
  console.log(`\n${plan ? formatTally(plan.tally) : formatUsage(used)}`);

  const report = {
    generatedAt: new Date().toISOString(),
    goldenFile: options.file,
    model: RULES_ASSISTANT_MODEL,
    judge: JUDGE_MODEL,
    usage: used,
    summary,
    results,
  };
  writeFileSync(RESULTS_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nResults written to ${RESULTS_PATH}`);
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile)
    appendFileSync(summaryFile, plan ? `### Rules eval spend\n\n${formatTally(plan.tally)}\n` : usageSummary(used));

  return summary.ok ? 0 : 1;
}

/** Runs the eval and sets the process's exit code: main's, or 1 when it throws. */
export async function run(argv: string[], deps: EvalDeps = {}): Promise<void> {
  try {
    process.exitCode = await main(argv, deps);
  } catch (err) {
    console.error(errorMessage(err));
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  void run(process.argv.slice(2), { plan: onThePlan() });
}
