import { useCallback, useState } from 'react';

/**
 * The row with an open pop-up, and a stable toggle. The pop-up gives itself a history entry for Back
 * (useBackCloses); links inside release the lock (releaseScrollLock).
 */
export function useOpenRow(): [string | null, (row: string) => void] {
  const [openRow, setOpenRow] = useState<string | null>(null);
  const toggle = useCallback((row: string) => setOpenRow((open) => (open === row ? null : row)), []);
  return [openRow, toggle];
}
