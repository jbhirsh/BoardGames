import { useCallback, useEffect, useState } from 'react';
import { safeStorage } from '../client/safeStorage';
import { present } from '../../shared/must.ts';

/**
 * A table count without version choice, per device (`gameroom:players:<key>`): Card Deck and
 * `card-deck.<game>`. Not `gameroom:version:<slug>`, which its hook would overwrite.
 */
const storageKey = (key: string) => `gameroom:players:${key}`;

function readCount(key: string): number | null {
  try {
    const stored = JSON.parse(safeStorage.get(storageKey(key)) ?? 'null') as { players?: unknown } | null;
    return Number.isInteger(stored?.players) ? (present(stored).players as number) : null;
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
 * `key`, else null. Null `key` is no table. Read once for each key.
 */
export function useTableCount(key: string | null, seed: number | null = null) {
  const open = () => (key === null ? null : (seed ?? readCount(key)));
  const [held, setHeld] = useState(() => ({ key, count: open() }));
  // A page can learn its key after it opens (a pad before the games answer). Read again then, ahead of the save.
  if (held.key !== key) setHeld({ key, count: open() });
  const { count } = held;
  const setCount = useCallback((n: number | null) => setHeld((was) => ({ key: was.key, count: n })), []);
  useEffect(() => {
    if (key !== null && count !== null) saveTableCount(key, count);
  }, [key, count]);
  return [count, setCount] as const;
}
