// The tools eval (#391): Claude suggests tools for ten collection games through the real call. The shared
// judge grades them (grading.ts), and it exits nonzero below ITEMS_SOUND_MIN or with any game unjudged.
//
// Usage: `npm run eval:tools`. Real Claude calls, about $0.50 to $1 per run on the API. It runs only when
// executed.
//
// Runs on the owner's plan first (../plan.ts, needs Claude Code), and in CI
// (eval.yml) when its code changes. Rules text: preview (TURSO_DATABASE_URL,
// TURSO_READ_TOKEN) or DEV_DB_PATH.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { onceMore } from '../../api/_lib/claude.ts';
import {
  haveFor,
  parseIdeas,
  requestIdeas,
  TOOLS_MODEL,
  TOOLS_TIMEOUT_MS,
  type ToolSource,
} from '../../api/_lib/toolIdeas.ts';
import type { RulesTextReader } from '../../api/_lib/rulesAssistant.ts';
import { writeUpSource } from '../../api/_lib/writeUp.ts';
import { openRulesText } from '../rulesDb.ts';
import { askJudge, JUDGE_MODEL } from '../judge.ts';
import { errorMessage, exitWith, runEach, signedInClient, writeReport } from '../shared.ts';
import { formatTally, onThePlan, type Plan } from '../plan.ts';
import {
  buildJudgePrompt,
  formatScorecard,
  readVerdict,
  summarize,
  VERDICT_SCHEMA,
  type GameResult,
} from './grading.ts';

/** The games asked about, by id. */
export const EVAL_GAMES = [
  // Three games have score pads (7 Wonders, Ticket to Ride, Dominion), not to re-suggest. Azul, Pandemic and
  // Catan suit tools; party games may need none. Love Letter left with its token pad.
  '7-wonders',
  'ticket-to-ride',
  'dominion',
  'azul',
  'pandemic',
  'catan',
  'mysterium',
  'one-night-werewolf',
  'exploding-kittens',
  'suspicion',
];

const SEED_PATH = fileURLToPath(new URL('../../test-fixtures/game-room.fixture.json', import.meta.url));
const RESULTS_PATH = fileURLToPath(new URL('./results.json', import.meta.url));

/** A collection game as test-fixtures/game-room.fixture.json holds it, as far as the eval reads it. */
interface SeedGame {
  id: string;
  name: string;
  players: string;
  dur: string;
  description: string;
  /** Its rulebooks in their tabs' order, which `rulebooks.position` keeps (the import wrote it from this list). */
  rulebooks: { key: string }[];
}

/** One game asked and judged; an error at any step is the result's, never a throw. */
async function suggestAndJudge(client: Anthropic, game: SeedGame, reader: RulesTextReader): Promise<GameResult> {
  const result: GameResult = { game: game.id, ms: 0, ideas: [], dropped: [], verdict: null, error: null };
  try {
    // Input as the fill-in tools job gives it (writeUpSource), rulebooks in `rulebooks.position` (seed)
    // order. Signs in like run-eval.ts.
    const keys = game.rulebooks.map((r) => r.key);
    const texts = await reader.texts(keys);
    const written = writeUpSource(game, keys, texts);
    const source: ToolSource = {
      ...written,
      have: haveFor(game.id, written.rulebooks.length > 0),
      seen: [],
      issues: [],
    };
    // The retry gets what is left of the one budget, as in the job.
    const started = performance.now();
    const deadline = started + TOOLS_TIMEOUT_MS;
    const reply = await onceMore(() =>
      requestIdeas(client, source, { timeoutMs: Math.max(0, deadline - performance.now()) }),
    );
    result.ms = Math.round(performance.now() - started);
    if (reply.stop !== 'end_turn') throw new Error(`the suggester stopped (${reply.stop ?? 'no reason'})`);
    const parsed = parseIdeas(reply.text);
    if ('refused' in parsed) throw new Error(`the answer can't be used: ${parsed.refused}`);
    result.ideas = parsed.ideas;
    result.dropped = parsed.dropped;
    // A verdict skipping a tool is re-asked once, at once, since judge answers
    // vary.
    const judgePrompt = buildJudgePrompt(source, parsed.ideas);
    let answer = await askJudge(client, VERDICT_SCHEMA, judgePrompt);
    result.verdict = readVerdict(answer);
    if (result.verdict && result.verdict.tools.length !== parsed.ideas.length) {
      answer = await askJudge(client, VERDICT_SCHEMA, judgePrompt);
      result.verdict = readVerdict(answer);
    }
    if (!result.verdict) throw new Error(`the judge's answer isn't a verdict: "${answer.slice(0, 120)}"`);
  } catch (err) {
    result.error = errorMessage(err);
  }
  return result;
}

/** What a run reaches outside itself, for its test. */
export interface ToolsEvalDeps {
  openRulesText?: typeof openRulesText;
  claude?: () => Anthropic;
  /** Set for a run of the file itself: answer on the owner's plan (../plan.ts). */
  plan?: Plan;
  writeResults?: (json: string) => void;
}

/** One eval run; resolves to the exit code. */
export async function main(argv: string[], deps: ToolsEvalDeps = {}): Promise<number> {
  const signedIn = await signedInClient('eval:tools', argv, JUDGE_MODEL, deps.claude, deps.plan);
  if (signedIn === 1) return 1;
  const { client, signIn } = signedIn;
  const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8')) as { collection: SeedGame[] };
  const games = EVAL_GAMES.map((id) => seed.collection.find((g) => g.id === id));
  const missing = EVAL_GAMES.filter((_, i) => games[i] === undefined);
  if (missing.length > 0) {
    console.error(`Not collection games in test-fixtures/game-room.fixture.json: ${missing.join(', ')}`);
    return 1;
  }

  const rules = await (deps.openRulesText ?? openRulesText)(process.env);
  const results = await runEach(
    games as SeedGame[],
    rules,
    `Suggesting with ${TOOLS_MODEL}, judged by ${JUDGE_MODEL} (signed in by ${signIn})`,
    (game) => suggestAndJudge(client, game, rules.reader),
  );

  const summary = summarize(results);
  console.log(`\n${formatScorecard(summary, results)}`);
  const report = {
    generatedAt: new Date().toISOString(),
    model: TOOLS_MODEL,
    judge: JUDGE_MODEL,
    summary,
    results,
  };
  if (deps.plan) console.log(`\n${formatTally(deps.plan.tally)}`);
  writeReport(report, RESULTS_PATH, deps.writeResults);
  return summary.ok ? 0 : 1;
}

if (import.meta.main) exitWith(() => main(process.argv.slice(2), { plan: onThePlan() }));
