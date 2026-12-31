import { FIRST_GAME, KINGDOM_LIST } from '../utils/kingdomCards';
import { useSavedState } from './useSavedState';

const KNOWN = new Set(KINGDOM_LIST.map((c) => c.name));

const readNames = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((n: unknown) => typeof n === 'string' && KNOWN.has(n)) ? v : null;

/** `first` is Dominion's New players list, `own` the one chosen from scratch. */
type KingdomList = 'first' | 'own';

/**
 * Dominion's saved Kingdom picks: New players' list (the first-game ten until changed) and one for
 * everyone else. The score pad reads `table`, the last one played.
 */
export function useKingdomPicks() {
  const [own, setOwn] = useSavedState<string[]>('gameroom:score:dominion:deal', [], readNames);
  const [first, setFirst] = useSavedState<string[]>('gameroom:score:dominion:first-game', [...FIRST_GAME], (v) => {
    const names = readNames(v);
    return names?.length ? names : null;
  });
  const [table, setTable] = useSavedState<KingdomList>('gameroom:score:dominion:table', 'own', (v) =>
    v === 'first' || v === 'own' ? v : null,
  );
  return { lists: { first: { picked: first, set: setFirst }, own: { picked: own, set: setOwn } }, table, setTable };
}
