import { useContext } from 'react';
import { safeStorage } from '../client/safeStorage';
import { ItemFilterContext } from '../context/filterContextValue';
import { useTableCount } from './useTableCount';

/**
 * A pad's starting player count: the table's, else the setup card's saved
 * (`gameroom:setup:<setupKey>:players`), within seats, else fewest.
 * The table's count is the player filter's. A game inside a deck (`deckKey`) has its own picked count, as its
 * rules page does. Read once; pad taps aren't written back.
 */
export function usePadPlayers(setupKey: string, seats: { min: number; max: number }, deckKey?: string): number {
  const filter = useContext(ItemFilterContext)?.players ?? 0;
  const [deck] = useTableCount(deckKey ?? null);
  const table = deckKey === undefined ? filter : (deck ?? 0);
  const fit = (n: number) => Math.min(seats.max, Math.max(seats.min, n));
  if (table > 0) return fit(table);
  try {
    const saved: unknown = JSON.parse(safeStorage.get(`gameroom:setup:${setupKey}:players`) ?? 'null');
    if (typeof saved === 'number' && Number.isInteger(saved)) return fit(saved);
  } catch {
    // Unreadable text: no count was saved.
  }
  return seats.min;
}
