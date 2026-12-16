// The games whose cards are written in code (#517), by slug. A game with a
// setup card in code (src/data/setup.ts) or a score pad in code
// (src/data/scoreCalculators.ts, whose Scoring Rules and calculator are one
// thing) shows those and never a database card, so Approve refuses a
// database card for such a part: two sources of truth would hide one.
//
// Written again here as `api` and `src` can't import each other;
// src/data/codeCards.ts is the page's copy, and a test holds the two equal to
// each other and to the code's own lists. Imports nothing, as the scripts
// load it under plain Node.

/** The games with a setup card in code. */
const SETUP = [
  '7-wonders',
  'analyze-me',
  'arkham-horror-remastered',
  'azul',
  'bananagrams',
  'caroling-charades',
  'catan',
  'codenames',
  'cranium',
  'cards-against-humanity',
  'dominion',
  'dungeon-crawler-carl-unstoppable',
  'exploding-kittens',
  'far-out-questions',
  'for-the-girls',
  'hogwarts-battle',
  'love-letter',
  'mysterium',
  'one-night-werewolf',
  'pandemic',
  'poetry-for-neanderthals',
  'risk',
  'suspicion',
  'taboo',
  'taco-goat-cheese-pizza',
  'taco-vs-burrito',
  'these-cards-will-get-you-drunk',
  'throw-throw-burrito',
  'ticket-to-ride',
  'truth-or-dare-tower',
  'uno',
] as const;

/** The games with a score pad in code. */
const SCORE_PADS = [
  '7-wonders',
  'analyze-me',
  'caroling-charades',
  'dominion',
  'dungeon-crawler-carl-unstoppable',
  'love-letter',
  'poetry-for-neanderthals',
  'taboo',
  'ticket-to-ride',
  'uno',
] as const;

export const CODE_SETUP_GAMES: readonly string[] = SETUP;
export const CODE_SCORE_PADS: readonly string[] = SCORE_PADS;

/** Whether the game has its `kind` part ('setup', 'scoring', 'calculator' or 'howto') written in code: no game has a How to play card in code. */
export function codeHasPart(slug: string, kind: string): boolean {
  if (kind === 'howto') return false;
  return kind === 'setup' ? SETUP.some((s) => s === slug) : SCORE_PADS.some((s) => s === slug);
}
