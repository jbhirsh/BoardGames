import { useCallback, useEffect, useState } from 'react';
import { safeStorage } from '../client/safeStorage';
import { PLAYERS_KEY, forgetAllNames, forgetName, rememberNames, rememberedNames } from '../client/playerNames';
import { useStorage } from './useStorage';

export interface RememberedNames {
  /** The names remembered on this phone, newest first. */
  names: readonly string[];
  /** False in a pad's preview, which remembers and forgets nothing. */
  writable: boolean;
  remember: (names: readonly string[]) => void;
  forget: (name: string) => void;
  forgetAll: () => void;
}

/**
 * The names this phone remembers (#626), from localStorage whatever the pad
 * saves its game in: a preview of a pad (StorageContext holding memory
 * storage) still offers them, but remembers and forgets nothing, like the rest
 * of a preview. Another tab's change shows here through the storage event.
 */
export function useRememberedNames(): RememberedNames {
  const writable = useStorage() === safeStorage;
  const [names, setNames] = useState(() => rememberedNames());
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === PLAYERS_KEY || e.key === null) setNames(rememberedNames());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const change = useCallback(
    (write: () => void) => {
      if (!writable) return;
      write();
      setNames(rememberedNames());
    },
    [writable],
  );
  const remember = useCallback((list: readonly string[]) => change(() => rememberNames(list)), [change]);
  const forget = useCallback((name: string) => change(() => forgetName(name)), [change]);
  const forgetAll = useCallback(() => change(forgetAllNames), [change]);
  return { names, writable, remember, forget, forgetAll };
}
