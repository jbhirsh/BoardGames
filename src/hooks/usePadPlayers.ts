import { useContext } from 'react';
import { safeStorage } from '../client/safeStorage';
import { ItemFilterContext } from '../context/filterContextValue';

/**
 * How many players a score pad starts with: the player filter's count, else
 * the one the game's setup card last used on this device
 * (`gameroom:setup:<slug>:players`, useSetupCard's), kept inside the pad's own
 * seats; the pad's fewest where neither is known. A count tapped on the pad
 * is the pad's alone and is never written back. Read once, as the pad opens.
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
