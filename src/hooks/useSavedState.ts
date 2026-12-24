import { useEffect, useState } from 'react';
import { useStorage } from './useStorage';

/**
 * State in localStorage as JSON under `key`, for table choices (map, Kingdom). `read` rejects
 * unknowns, falling back to `initial`; `chosen` overrides stored. Without storage, plain state;
 * previews use memory (StorageContext).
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
