import { useEffect, useState } from 'react';
import { useStorage } from './useStorage';

/**
 * State kept in localStorage as JSON under `key`, so a score pad's choice
 * for the whole table (the map played, the Kingdom) survives a reload with
 * the game. `read` turns what's stored into a value, or null for anything
 * it doesn't recognise, which falls back to `initial`. `chosen`, when
 * given, wins over what's stored (a link that opens the pad set for
 * something). Where storage is unavailable it's ordinary state; a preview
 * of a pad (StorageContext) keeps it in memory.
 */
export function useSavedState<T>(
  key: string,
  initial: T,
  read: (stored: unknown) => T | null,
  chosen: T | null = null,
): [T, (value: T) => void] {
  const storage = useStorage();
  const [value, setValue] = useState<T>(() => {
    if (chosen !== null) return chosen;
    try {
      return read(JSON.parse(storage.get(key) ?? 'null')) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    storage.set(key, JSON.stringify(value));
  }, [storage, key, value]);
  return [value, setValue];
}
