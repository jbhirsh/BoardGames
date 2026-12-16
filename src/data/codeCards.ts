/**
 * Which parts of a game's cards are written in code (#517): a setup card in
 * setup.ts, a score pad (its Scoring Rules and its calculator) in
 * scoreCalculators.ts. Code wins over a database card, so the review sheet
 * offers no Approve for such a part, and the API refuses one
 * (api/_lib/codeCards.ts, its copy of the same, held equal by a test).
 */
import { SCORE_CALCULATORS } from './scoreCalculators';
import { SETUP_GAMES } from './setup';
import type { CardKind } from './gameCards';

/** Whether the game has its `kind` part written in code. */
export function codeHasPart(slug: string, kind: CardKind): boolean {
  if (kind === 'howto') return false;
  return kind === 'setup' ? SETUP_GAMES.includes(slug) : SCORE_CALCULATORS.has(slug);
}
