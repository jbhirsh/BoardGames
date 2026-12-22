/**
 * Which parts of a game's cards are written in code (#517): a setup card in
 * setup.ts and deckSetup.ts, a score pad (its Scoring Rules and its
 * calculator) in scoreCalculators.ts. An approved database card replaces it
 * (#575).
 */
import { SCORE_PAD_KEYS } from './scoreCalculators';
import { setupCardFor } from './setup';
import type { CardKind } from './gameCards';

/**
 * Whether the game has its `kind` part written in code, an old version that
 * visitors see until a card is approved; `part` is one of its sub-games or
 * tabs ('' for the game itself), a setup card keyed `game.part` and a pad
 * `game/part`.
 */
export function codeHasPart(slug: string, kind: CardKind, part = ''): boolean {
  if (kind === 'howto') return false;
  if (kind === 'setup') return setupCardFor(part ? `${slug}.${part}` : slug) !== undefined;
  return SCORE_PAD_KEYS.includes(part ? `${slug}/${part}` : slug);
}
