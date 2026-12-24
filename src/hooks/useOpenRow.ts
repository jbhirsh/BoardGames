import { useCallback, useState } from 'react';

/**
 * The row with an open pop-up, and a stable toggle. Not in history: it pins the page, so Back would
 * pin at top; links inside release the lock (releaseScrollLock).
 */
export function useOpenRow(): [string | null, (row: string) => void] {
  const [openRow, setOpenRow] = useState<string | null>(null);
  const toggle = useCallback((row: string) => setOpenRow((open) => (open === row ? null : row)), []);
  return [openRow, toggle];
}
