import { safeStorage, type SafeStorage } from './safeStorage';
import { mergeNames, readNames, withoutName } from '../utils/playerNames';

// The names of the people this phone plays with (#626), newest first, kept in
// localStorage only: nothing here is sent to the API, and the list never
// reaches Sentry (src/instrument.ts scrubs names out of breadcrumbs). This is
// the one module that reads or writes the key.
export const PLAYERS_KEY = 'gameroom:player-names';

function read(store: SafeStorage): string[] {
  try {
    return readNames(JSON.parse(store.get(PLAYERS_KEY) ?? 'null'));
  } catch {
    return [];
  }
}

/** The names remembered, newest first; none where storage can't be read. */
export function rememberedNames(store: SafeStorage = safeStorage): string[] {
  return read(store);
}

function write(store: SafeStorage, names: readonly string[]): void {
  if (names.length) store.set(PLAYERS_KEY, JSON.stringify(names));
  else store.remove(PLAYERS_KEY);
}

/** Puts these names at the front of the list (see `mergeNames`). */
export function rememberNames(names: readonly string[], store: SafeStorage = safeStorage): void {
  const next = mergeNames(read(store), names);
  if (next.length) write(store, next);
}

/** Forgets one person's name. */
export function forgetName(name: string, store: SafeStorage = safeStorage): void {
  write(store, withoutName(read(store), name));
}

/** Forgets every name. */
export function forgetAllNames(store: SafeStorage = safeStorage): void {
  store.remove(PLAYERS_KEY);
}
