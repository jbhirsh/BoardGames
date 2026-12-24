import { KINGDOM_LIST } from '../utils/kingdomCards';
import { useSavedState } from './useSavedState';

const KNOWN = new Set(KINGDOM_LIST.map((c) => c.name));

/**
 * A Dominion table's ten picked Kingdom cards, saved with the game. Choose Kingdom cards writes
 * them and the score pad reads them, under one key.
 */
export function useKingdomPicks() {
  return useSavedState<string[]>('gameroom:score:dominion:deal', [], (v) =>
    Array.isArray(v) && v.every((n: unknown) => typeof n === 'string' && KNOWN.has(n)) ? v : null,
  );
}
