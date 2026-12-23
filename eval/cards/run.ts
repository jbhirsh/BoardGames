// The cards eval (#517): has Generate (api/_lib/cardDraft.ts, through the real
// call) draft the scoring rules and the Score Calculator for ten games whose
// score pad the site already has, from the rulebook text the preview database
// holds, and checks each calculator against what that pad says (grading.ts).
// It saves nothing. Exits nonzero unless every game was answered and came out
// right, and a game's scoring rules hold the rule that ends the game.
//
// Usage: `npm run eval:cards`, signed in as the other evals are (the eval's
// own ANTHROPIC_API_KEY, in the environment or .env.local), reading the
// rulebooks with TURSO_DATABASE_URL and TURSO_READ_TOKEN or DEV_DB_PATH
// (eval/rulesDb.ts). Each run is ten real Claude requests by Sonnet, about
// 30 cents. It runs only by hand: no workflow calls it.
//
// The run happens only when this file is executed; importing it, as its test
// does, runs nothing.

import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MAX_RETRIES } from '../../api/_lib/claude.ts';
import { cardsFrom, requestCards } from '../../api/_lib/cardDraft.ts';
import { writeUpSource } from '../../api/_lib/writeUp.ts';
import { openRulesText } from '../rulesDb.ts';
import { claudeSignIn } from '../cli.ts';
import { errorMessage, exitWith } from '../shared.ts';
import {
  allRight,
  CARDS_GAMES,
  formatScorecard,
  problemsOf,
  type CardsGame,
  type CardsResult,
  type Drafted,
} from './grading.ts';

/** One game drafted and checked; an error at any step is the result's, never a throw. */
async function draftAndCheck(
  client: Anthropic,
  game: CardsGame,
  texts: ReadonlyMap<string, string>,
): Promise<CardsResult> {
  const label = game.part === '' ? game.id : `${game.id}/${game.part}`;
  const result: CardsResult = { game: label, ms: 0, problems: [], error: null };
  const started = performance.now();
  try {
    const source = writeUpSource(
      { name: game.name, players: game.players, dur: null, description: '' },
      [game.key],
      texts,
    );
    const drafted = await cardsFrom(
      (src, kinds, timeoutMs, draft) => requestCards(client, src, kinds, { timeoutMs, draft }),
      source,
      ['scoring', 'calculator'],
    );
    result.problems = problemsOf((drafted.cards.calculator ?? null) as Drafted | null, game.expect);
    const scoring = drafted.cards.scoring as { rules?: { end?: boolean; outcome?: string | null }[] } | undefined;
    if (!scoring?.rules?.some((r) => r.end || r.outcome))
      result.problems.push('its scoring rules have no rule that ends the game');
  } catch (err) {
    result.error = errorMessage(err);
  }
  result.ms = Math.round(performance.now() - started);
  return result;
}

/** One eval run; resolves to the exit code. */
export async function main(argv: string[]): Promise<number> {
  if (argv.length > 0) {
    console.error(`npm run eval:cards takes no arguments (got ${argv.join(' ')})`);
    return 1;
  }
  const signIn = claudeSignIn(process.env);
  if (!signIn) {
    console.error('ANTHROPIC_API_KEY (or the workload identity variables) not set: export it or add it to .env.local.');
    return 1;
  }
  const client = new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES });
  const rules = await openRulesText(process.env);
  try {
    const texts = await rules.reader.texts(CARDS_GAMES.map((g) => g.key));
    console.log(`Drafting with Sonnet, signed in by ${signIn}`);
    const results = await Promise.all(CARDS_GAMES.map((game) => draftAndCheck(client, game, texts)));
    console.log(`\n${formatScorecard(results)}`);
    return allRight(results) ? 0 : 1;
  } finally {
    rules.close();
  }
}

if (import.meta.main) exitWith(() => main(process.argv.slice(2)));
