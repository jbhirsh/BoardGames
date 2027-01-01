import { useCallback, useState } from 'react';
import { withCover } from '../components/growPopup';
import { reopening } from '../client/popupReopen';

/**
 * The row with an open pop-up, and a stable toggle. The pop-up gives itself a history entry for Back
 * (useBackCloses); links inside release the lock (releaseScrollLock). Back from a game's History opens its row again.
 */
export function useOpenRow(): [string | null, (row: string, anchor: string) => void] {
  const [openRow, setOpenRow] = useState<string | null>(() => reopening()?.name ?? null);
  const toggle = useCallback(
    (row: string, anchor: string) => withCover(() => setOpenRow((open) => (open === row ? null : row)), anchor),
    [],
  );
  return [openRow, toggle];
}
