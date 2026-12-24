import { useEffect, useState } from 'react';
import { safeStorage } from '../client/safeStorage';

/**
 * A table count without version choice, per device (`gameroom:players:<key>`): Card Deck and
 * `card-deck.<game>`. Not `gameroom:version:<slug>`, which its hook would overwrite.
 */
const storageKey = (key: string) => `gameroom:players:${key}`;

function readCount(key: string): number | null {
  try {
    const stored = JSON.parse(safeStorage.get(storageKey(key)) ?? 'null') as { players?: unknown } | null;
    return Number.isInteger(stored?.players) ? (stored!.players as number) : null;
  } catch {
    return null;
  }
}

/** Keeps `n` as the count for `key`, before the page that reads it is open. */
function saveTableCount(key: string, n: number) {
  safeStorage.set(storageKey(key), JSON.stringify({ players: n, part: null }));
}

/**
 * A table's player count: `seed` (the filter's, which wins and is saved), else the one saved for
 * `key`, else null. Null `key` is no table. Read once on open.
 */
export function useTableCount(key: string | null, seed: number | null = null) {
  const [count, setCount] = useState<number | null>(() => (key === null ? null : (seed ?? readCount(key))));
  useEffect(() => {
    if (key !== null && count !== null) saveTableCount(key, count);
  }, [key, count]);
  return [count, setCount] as const;
}
