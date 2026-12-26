import { useCallback, useEffect, useState } from 'react';
import { useStorage } from './useStorage';

/**
 * State in localStorage as JSON under `key`, for table choices (map, Kingdom). `read` rejects
 * unknowns, falling back to `initial`. A new `key` reads its own value, as one component can turn
 * from page to page (the Rule Helper's parts). Without storage, plain state; previews use memory
 * (StorageContext).
 */
export function useSavedState<T>(
  key: string,
  initial: T,
  read: (stored: unknown) => T | null,
): [T, (value: T) => void] {
  const storage = useStorage();
  const load = (): T => {
    try {
      return read(JSON.parse(storage.get(key) ?? 'null')) ?? initial;
    } catch {
      return initial;
    }
  };
  const [held, setHeld] = useState(() => ({ key, value: load() }));
  // Read during render, so the value held for the old key is never written under the new one.
  let current = held;
  if (held.key !== key) {
    current = { key, value: load() };
    setHeld(current);
  }
  const { value } = current;
  useEffect(() => {
    storage.set(key, JSON.stringify(value));
  }, [storage, key, value]);
  const setValue = useCallback((next: T) => setHeld({ key, value: next }), [key]);
  return [value, setValue];
}
