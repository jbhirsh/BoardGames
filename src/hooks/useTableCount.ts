import { useEffect, useState } from 'react';
import { safeStorage } from '../client/safeStorage';

/**
 * A count kept for a table that has no version to choose, on this device
 * (`gameroom:players:<key>`): the Card Deck's own, and each game inside it's,
 * `card-deck.<game>`. Not the old version picker's key (`gameroom:version:<slug>`),
 * which that hook, called for every game, would write over.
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
export function saveTableCount(key: string, n: number) {
  safeStorage.set(storageKey(key), JSON.stringify({ players: n, part: null }));
}

/**
 * How many are playing at one table: what was saved for `key`, or `seed`
 * where one is given (the players filter, which wins and is saved), else
 * null until one is chosen. A null `key` is no table. The count is read once,
 * when the page opens, so a page keyed by its table takes the next one
 * afresh. `remembered` false ignores what was saved, so the page asks again
 * (the seed still wins).
 */
export function useTableCount(key: string | null, seed: number | null = null, remembered = true) {
  const [count, setCount] = useState<number | null>(() =>
    key === null ? null : (seed ?? (remembered ? readCount(key) : null)),
  );
  useEffect(() => {
    if (key !== null && count !== null) saveTableCount(key, count);
  }, [key, count]);
  return [count, setCount] as const;
}
