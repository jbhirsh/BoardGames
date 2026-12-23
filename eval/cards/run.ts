// The cards eval (#517): has Generate (api/_lib/cardDraft.ts, through the real
// calls: the draft, its review and the quote check) draft the scoring rules and the Score Calculator for a few made-up
// games (rulebooks.ts), and one game's setup card, and checks them against what
// those rulebooks say (grading.ts). It saves nothing and reads no database.
// Exits nonzero unless every game was answered and came out right, and a
// game's scoring rules hold the rule that ends the game.
//
// Usage: `npm run eval:cards`. Claude is the owner's plan (../plan.ts): it needs
// Claude Code on the PATH, signed in by CLAUDE_CODE_OAUTH_TOKEN or the
// machine's own login. Only once the plan is at its usage limit does it go to
// the API, on paid credits, signed in as the other evals are. CI runs it in
// eval.yml's required job when a ready PR changes what it asks or is given.
//
// The run happens only when this file is executed; importing it, as its test
// does, runs nothing.

import type Anthropic from '@anthropic-ai/sdk';
import { requestBacks } from '../../api/_lib/cardBacks.ts';
import { CARD_MODEL, cardsFrom, requestCards } from '../../api/_lib/cardDraft.ts';
import { writeUpSource } from '../../api/_lib/writeUp.ts';
import { formatTally, newTally, planClient, runClaude, type RunClaude } from '../plan.ts';
import { errorMessage, exitWith, signedInClient } from '../shared.ts';
import {
  allRight,
  CARDS_GAMES,
  formatScorecard,
  problemsOf,
  setupProblemsOf,
  type CardsGame,
  type CardsResult,
  type Drafted,
  type DraftedSetup,
} from './grading.ts';

/** One game drafted and checked; an error at any step is the result's, never a throw. */
async function draftAndCheck(client: Anthropic, game: CardsGame): Promise<CardsResult> {
  const result: CardsResult = { game: game.name, ms: 0, problems: [], error: null };
  const started = performance.now();
  try {
    const source = writeUpSource(
      { name: game.name, players: game.players, dur: null, description: '' },
      [game.name],
      new Map([[game.name, game.book]]),
    );
    const drafted = await cardsFrom(
      (src, kinds, timeoutMs, draft, coverage) => requestCards(client, src, kinds, { timeoutMs, draft, coverage }),
      source,
      game.setup ? ['scoring', 'calculator', 'setup'] : ['scoring', 'calculator'],
      // As Generate asks (api/_resolvers/gameCards.ts): each draft reviewed once, then each quote checked for what it backs.
      { review: true, askBacks: (claims, timeoutMs) => requestBacks(client, claims, { timeoutMs }) },
    );
    result.problems = problemsOf((drafted.cards.calculator ?? null) as Drafted | null, game.expect);
    const scoring = drafted.cards.scoring as { rules?: { end?: boolean; outcome?: string | null }[] } | undefined;
    if (!scoring?.rules?.some((r) => r.end || r.outcome))
      result.problems.push('its scoring rules have no rule that ends the game');
    if (game.setup)
      result.problems.push(...setupProblemsOf((drafted.cards.setup ?? null) as DraftedSetup | null, game.setup));
  } catch (err) {
    result.error = errorMessage(err);
  }
  result.ms = Math.round(performance.now() - started);
  return result;
}

/** The API's client for a run whose plan is at its limit, or null (said why) when it can't sign in. */
export async function paidClient(api?: () => Anthropic): Promise<Anthropic | null> {
  const signedIn = await signedInClient('eval:cards', [], CARD_MODEL, api);
  return signedIn === 1 ? null : signedIn.client;
}

/** One eval run; resolves to the exit code. */
export async function main(argv: string[], run: RunClaude = runClaude, api?: () => Anthropic): Promise<number> {
  if (argv.length > 0) {
    console.error(`npm run eval:cards takes no arguments (got ${argv.join(' ')})`);
    return 1;
  }
  const tally = newTally();
  const client = planClient(run, paidClient.bind(null, api), tally);
  console.log('Drafting with Claude Code, on the plan');
  const results = await Promise.all(CARDS_GAMES.map((game) => draftAndCheck(client, game)));
  console.log(`\n${formatScorecard(results)}\n\n${formatTally(tally)}`);
  return allRight(results) ? 0 : 1;
}

if (import.meta.main) exitWith(() => main(process.argv.slice(2)));
