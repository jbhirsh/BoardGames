// The write-up eval (#391): drafts a write-up for ten collection games
// through the real drafting call (api/_lib/writeUp.ts), from what the site
// would draft from (the game's row, its description and its rulebooks'
// text in their tabs' order, put together by writeUpSource() as the site
// does, with the retry given what is left of the same budget), has Claude
// Sonnet 5.5 judge each draft (eval/write-up/grading.ts says how), prints a
// scorecard, writes eval/write-up/results.json, and exits nonzero unless
// every draft was judged, GROUNDED_MIN of them grounded. The rulebooks' order is the seed's list,
// which `rulebooks.position` was imported from.
//
// The games are ones the collection already has a write-up for, which the
// drafter never sees: the judge alone reads it, as the house style. The two
// games whose write-ups the drafter is shown as its examples (HOUSE_STYLE)
// are left out. The description is the collection's own, as its rows hold
// it.
//
// Usage: `npm run eval:write-up`. Signs in as eval/run-eval.ts does: the
// eval's own ANTHROPIC_API_KEY locally (in the environment or .env.local),
// workload identity in CI (eval.yml's required job, when this eval's code
// changes), and reads the rulebooks' text from the preview database with a
// read-only token (TURSO_DATABASE_URL and TURSO_READ_TOKEN,
// eval/rulesDb.ts) or DEV_DB_PATH.
// Each run is real Claude calls: about 10 drafts by Haiku and 10 judgements
// by Sonnet at medium effort, about a dollar or two.
//
// The run happens only when this file is executed; importing it, as its
// test does, runs nothing.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MAX_RETRIES, onceMore } from '../../api/_lib/claude.ts';
import {
  draftPrompt,
  parseDraft,
  requestDraft,
  ungrounded,
  writeUpSource,
  WRITE_UP_MODEL,
  WRITE_UP_TIMEOUT_MS,
  type Section,
} from '../../api/_lib/writeUp.ts';
import type { RulesTextReader } from '../../api/_lib/rulesAssistant.ts';
import { claudeSignIn } from '../cli.ts';
import { openRulesText } from '../rulesDb.ts';
import {
  buildJudgePrompt,
  formatScorecard,
  readVerdict,
  summarize,
  VERDICT_SCHEMA,
  type GameResult,
} from './grading.ts';

/** The games drafted, by id: ten with a write-up and a rulebook, none of them HOUSE_STYLE's. */
export const EVAL_GAMES = [
  'azul',
  'pandemic',
  '7-wonders',
  'ticket-to-ride',
  'mysterium',
  'love-letter',
  'exploding-kittens',
  'dominion',
  'catan',
  'suspicion',
];

/** The judge's model: stronger than the drafter's, and another one. */
export const WRITE_UP_JUDGE_MODEL = 'claude-sonnet-5-5';

const SEED_PATH = fileURLToPath(new URL('../../data/seed.json', import.meta.url));
const RESULTS_PATH = fileURLToPath(new URL('./results.json', import.meta.url));

/** A collection game as data/seed.json holds it, as far as the eval reads it. */
interface SeedGame {
  id: string;
  name: string;
  players: string;
  dur: string;
  description: string;
  detail: Section[];
  /** Its rulebooks in their tabs' order, which `rulebooks.position` keeps (the import wrote it from this list). */
  rulebooks: { key: string }[];
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The judge's answer for one draft, as JSON text; throws when it gave none. */
async function judge(client: Anthropic, prompt: string): Promise<string> {
  const reply = await onceMore(() =>
    client.beta.messages.create({
      model: WRITE_UP_JUDGE_MODEL,
      // Medium effort, with room to think: at low it missed rules that were
      // there in long rulebooks, so the same draft passed one run and failed the next.
      max_tokens: 16384,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: VERDICT_SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    }),
  );
  if (reply.stop_reason !== 'end_turn') throw new Error(`the judge stopped (${reply.stop_reason ?? 'no reason'})`);
  return reply.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
}

/** One game drafted and judged; an error at any step is the result's, never a throw. */
async function draftAndJudge(client: Anthropic, game: SeedGame, reader: RulesTextReader): Promise<GameResult> {
  const result: GameResult = {
    game: game.id,
    ms: 0,
    sections: [],
    flagged: [],
    sourceChars: { rulebooks: [], description: 0 },
    verdict: null,
    error: null,
  };
  try {
    // As the site builds it (writeUpSource): every rulebook in its tabs'
    // order, and the row's fields alone, so the human write-up (`detail`)
    // can't reach the drafter.
    const keys = game.rulebooks.map((r) => r.key);
    const texts = await reader.texts(keys);
    const source = writeUpSource(game, keys, texts);
    // Shown in the scorecard, so a draft judged ungrounded can be told from one given no rules.
    result.sourceChars = {
      rulebooks: keys.map((key) => texts.get(key)?.length ?? 0),
      description: game.description.length,
    };
    // The retry gets what is left of the one budget, as in the site.
    const started = performance.now();
    const deadline = started + WRITE_UP_TIMEOUT_MS;
    const reply = await onceMore(() =>
      requestDraft(client, source, { timeoutMs: Math.max(0, deadline - performance.now()) }),
    );
    result.ms = Math.round(performance.now() - started);
    if (reply.stop !== 'end_turn') throw new Error(`the drafter stopped (${reply.stop ?? 'no reason'})`);
    const parsed = parseDraft(reply.text);
    if ('refused' in parsed) throw new Error(`the draft can't be used: ${parsed.refused}`);
    result.sections = parsed.sections;
    result.flagged = ungrounded(parsed.sections, source).flat();
    const answer = await judge(client, buildJudgePrompt(draftPrompt(source), game.detail, parsed.sections));
    result.verdict = readVerdict(answer);
    if (!result.verdict) throw new Error(`the judge's answer isn't a verdict: "${answer.slice(0, 120)}"`);
  } catch (err) {
    result.error = errorMessage(err);
  }
  return result;
}

/** What a run reaches outside itself, for its test. */
export interface WriteUpEvalDeps {
  openRulesText?: typeof openRulesText;
  claude?: () => Anthropic;
  writeResults?: (json: string) => void;
}

/** One eval run; resolves to the exit code. */
export async function main(argv: string[], deps: WriteUpEvalDeps = {}): Promise<number> {
  if (argv.length > 0) {
    console.error(`npm run eval:write-up takes no arguments (got ${argv.join(' ')})`);
    return 1;
  }
  const signIn = claudeSignIn(process.env);
  if (!signIn) {
    console.error('ANTHROPIC_API_KEY (or the workload identity variables) not set: export it or add it to .env.local.');
    return 1;
  }
  const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8')) as { collection: SeedGame[] };
  const games = EVAL_GAMES.map((id) => seed.collection.find((g) => g.id === id));
  const missing = EVAL_GAMES.filter((_, i) => !games[i]?.detail.length);
  if (missing.length > 0) {
    console.error(`Not collection games with a write-up in data/seed.json: ${missing.join(', ')}`);
    return 1;
  }

  // No key passed: the SDK signs in from the environment, and keeps the
  // token for every call. Reading a model (no tokens) signs in first, so a
  // federated sign-in fails here, saying why, rather than in every game.
  const client = deps.claude?.() ?? new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES });
  try {
    await client.models.retrieve(WRITE_UP_JUDGE_MODEL);
  } catch (err) {
    console.error(`Could not sign in to Claude (${signIn}): ${errorMessage(err)}`);
    return 1;
  }

  const rules = await (deps.openRulesText ?? openRulesText)(process.env);
  const results: GameResult[] = [];
  try {
    console.log(`Drafting with ${WRITE_UP_MODEL}, judged by ${WRITE_UP_JUDGE_MODEL} (signed in by ${signIn})`);
    for (const game of games as SeedGame[]) {
      process.stdout.write(`${game.id} ... `);
      const result = await draftAndJudge(client, game, rules.reader);
      console.log(result.error ? 'error' : `${result.ms} ms`);
      results.push(result);
    }
  } finally {
    rules.close();
  }

  const summary = summarize(results);
  console.log(`\n${formatScorecard(summary, results)}`);
  const report = {
    generatedAt: new Date().toISOString(),
    model: WRITE_UP_MODEL,
    judge: WRITE_UP_JUDGE_MODEL,
    summary,
    results,
  };
  (deps.writeResults ?? ((json) => writeFileSync(RESULTS_PATH, json)))(`${JSON.stringify(report, null, 2)}\n`);
  return summary.ok ? 0 : 1;
}

if (import.meta.main) {
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (err: unknown) => {
      console.error(errorMessage(err));
      process.exitCode = 1;
    },
  );
}
