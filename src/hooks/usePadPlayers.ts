import { useContext } from 'react';
import { safeStorage } from '../client/safeStorage';
import { ItemFilterContext } from '../context/filterContextValue';

/**
 * A pad's starting player count: the filter's, else the setup card's saved
 * (`gameroom:setup:<slug>:players`), within seats, else fewest. Read once; pad taps aren't written
 * back.
 */
export function usePadPlayers(slug: string, seats: { min: number; max: number }): number {
  const filter = useContext(ItemFilterContext)?.players ?? 0;
  const fit = (n: number) => Math.min(seats.max, Math.max(seats.min, n));
  if (filter > 0) return fit(filter);
  try {
    const saved: unknown = JSON.parse(safeStorage.get(`gameroom:setup:${slug}:players`) ?? 'null');
    if (typeof saved === 'number' && Number.isInteger(saved)) return fit(saved);
  } catch {
    // Unreadable text: no count was saved.
  }
  return seats.min;
}
