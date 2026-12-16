import { KINGDOM_LIST } from '../utils/kingdomCards';
import { useSavedState } from './useSavedState';

const KNOWN = new Set(KINGDOM_LIST.map((c) => c.name));

/**
 * The ten Kingdom cards a Dominion game's table picked (by name), kept with
 * the game. The setup card's Choose Kingdom cards pop-up writes them and the score
 * pad reads them, so both name the same saved key.
 */
export function useKingdomPicks() {
  return useSavedState<string[]>('gameroom:score:dominion:deal', [], (v) =>
    Array.isArray(v) && v.every((n: unknown) => typeof n === 'string' && KNOWN.has(n)) ? v : null,
  );
}
