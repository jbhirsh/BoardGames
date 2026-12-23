// The write-up eval (#391): drafts a write-up for ten collection games
// through the real drafting call (api/_lib/writeUp.ts), from what the site
// would draft from (the game's row, its description and its rulebooks'
// text in their tabs' order, put together by writeUpSource() as the site
// does, with the retry given what is left of the same budget), has the
// shared judge (eval/judge.ts) grade each draft (eval/write-up/grading.ts says how), prints a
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
// Usage: `npm run eval:write-up`. Claude is the owner's plan first
// (../plan.ts), so it needs Claude Code on the PATH, signed in; the API, past
// the plan's limit, is signed in as eval/run-eval.ts does. CI runs it in
// eval.yml's required job when this eval's code changes. It reads the rulebooks' text from the preview database with a
// read-only token (TURSO_DATABASE_URL and TURSO_READ_TOKEN,
// eval/rulesDb.ts) or DEV_DB_PATH.
// Each run is real Claude calls: about 10 drafts by Sonnet and 10 judgements
// by Sonnet at medium effort, about half a dollar to a dollar on the API.
//
// The run happens only when this file is executed; importing it, as its
// test does, runs nothing.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { onceMore } from '../../api/_lib/claude.ts';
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
import { openRulesText } from '../rulesDb.ts';
import { askJudge, JUDGE_MODEL } from '../judge.ts';
import { errorMessage, exitWith, runEach, signedInClient, writeReport } from '../shared.ts';
import { formatTally, onThePlan, type Plan } from '../plan.ts';
import {
  buildJudgePrompt,
  contentBreaks,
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

const SEED_PATH = fileURLToPath(new URL('../../test-fixtures/game-room.fixture.json', import.meta.url));
const RESULTS_PATH = fileURLToPath(new URL('./results.json', import.meta.url));

/** A collection game as test-fixtures/game-room.fixture.json holds it, as far as the eval reads it. */
interface SeedGame {
  id: string;
  name: string;
  players: string;
  dur: string;
  description: string;
  detail: Section[];
  /** Its rulebooks in their tabs' order, which `rulebooks.position` keeps (the import wrote it from this list). */
  rulebooks: { key: string; sub: string | null }[];
}

/** One game drafted and judged; an error at any step is the result's, never a throw. */
async function draftAndJudge(client: Anthropic, game: SeedGame, reader: RulesTextReader): Promise<GameResult> {
  const result: GameResult = {
    game: game.id,
    ms: 0,
    sections: [],
    flagged: [],
    short: null,
    contentBreaks: [],
    sourceChars: { rulebooks: [], description: 0 },
    verdict: null,
    error: null,
  };
  try {
    // As the site builds it (writeUpSource): the game's own rulebooks (not a
    // game inside it's: Europe, Cities and Knights) in its tabs' order, and the row's fields alone, so the human write-up (`detail`)
    // can't reach the drafter.
    const keys = game.rulebooks.filter((r) => !r.sub).map((r) => r.key);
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
    result.short = parsed.short;
    result.contentBreaks = contentBreaks(
      `${parsed.short ?? ''}\n${parsed.sections.map((s) => `${s.heading}\n${s.body}`).join('\n')}`,
    );
    const answer = await askJudge(
      client,
      VERDICT_SCHEMA,
      buildJudgePrompt(draftPrompt(source), game.detail, parsed.sections, parsed.short),
    );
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
  /** Set for a run of the file itself: answer on the owner's plan (../plan.ts). */
  plan?: Plan;
  writeResults?: (json: string) => void;
}

/** One eval run; resolves to the exit code. */
export async function main(argv: string[], deps: WriteUpEvalDeps = {}): Promise<number> {
  const signedIn = await signedInClient('eval:write-up', argv, JUDGE_MODEL, deps.claude, deps.plan);
  if (signedIn === 1) return 1;
  const { client, signIn } = signedIn;
  const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8')) as { collection: SeedGame[] };
  const games = EVAL_GAMES.map((id) => seed.collection.find((g) => g.id === id));
  const missing = EVAL_GAMES.filter((_, i) => !games[i]?.detail.length);
  if (missing.length > 0) {
    console.error(
      `Not collection games with a write-up in test-fixtures/game-room.fixture.json: ${missing.join(', ')}`,
    );
    return 1;
  }

  const rules = await (deps.openRulesText ?? openRulesText)(process.env);
  const results = await runEach(
    games as SeedGame[],
    rules,
    `Drafting with ${WRITE_UP_MODEL}, judged by ${JUDGE_MODEL} (signed in by ${signIn})`,
    (game) => draftAndJudge(client, game, rules.reader),
  );

  const summary = summarize(results);
  console.log(`\n${formatScorecard(summary, results)}`);
  const report = {
    generatedAt: new Date().toISOString(),
    model: WRITE_UP_MODEL,
    judge: JUDGE_MODEL,
    summary,
    results,
  };
  if (deps.plan) console.log(`\n${formatTally(deps.plan.tally)}`);
  writeReport(report, RESULTS_PATH, deps.writeResults);
  return summary.ok ? 0 : 1;
}

if (import.meta.main) exitWith(() => main(process.argv.slice(2), { plan: onThePlan() }));
