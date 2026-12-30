// Web Storage that never throws: blocked, full or missing storage reads as
// nothing stored.

export interface SafeStorage {
  /** The stored value, or null when there is none or storage can't be read. */
  get: (key: string) => string | null;
  /** Stores the value, and says whether it was stored. */
  set: (key: string, value: string) => boolean;
  remove: (key: string) => void;
}

/** A SafeStorage over a store reached through `store`, which may itself throw. */
export function createSafeStorage(store: () => Storage): SafeStorage {
  return {
    get(key) {
      try {
        return store().getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        store().setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        store().removeItem(key);
      } catch {
        // Nothing could have been stored there either.
      }
    },
  };
}

/** localStorage, kept across visits. */
export const safeStorage = createSafeStorage(() => window.localStorage);

/** sessionStorage, kept for the tab's session, which a reload outlives. */
export const safeSessionStorage = createSafeStorage(() => window.sessionStorage);

/** In-memory SafeStorage: pad previews never touch the saved game. */
export function createMemoryStorage(): SafeStorage {
  const kept = new Map<string, string>();
  return {
    get: (key) => kept.get(key) ?? null,
    set(key, value) {
      kept.set(key, value);
      return true;
    },
    remove: (key) => void kept.delete(key),
  };
}
