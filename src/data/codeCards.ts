/**
 * Which parts of a game's cards are written in code (#517): a score pad (its
 * Scoring Rules and its calculator) in scoreCalculators.ts. An approved database card replaces it
 * (#575).
 */
import { SCORE_PAD_KEYS } from './scoreCalculators';
import type { CardKind } from './gameCards';

/**
 * Whether the game has its `kind` part written in code, an old version that
 * visitors see until a card is approved; `part` is one of its sub-games or
 * tabs ('' for the game itself), a pad keyed `game/part`.
 */
export function codeHasPart(slug: string, kind: CardKind, part = ''): boolean {
  if (kind === 'howto' || kind === 'setup') return false;
  return SCORE_PAD_KEYS.includes(part ? `${slug}/${part}` : slug);
}
