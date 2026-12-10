import { useCallback, useState } from 'react';

/**
 * Which row of a list has its pop-up open, and a toggle for it. The pop-up
 * isn't kept in the history entry: it pins the page, so one opened as Back
 * restored the list would pin it at the top, and a link inside it lets the
 * page go first (releaseScrollLock) so Back finds the list where it was left,
 * with the pop-up closed. The toggle keeps its identity, so the rows it is
 * handed to can skip a redraw.
 */
export function useOpenRow(): [string | null, (row: string) => void] {
  const [openRow, setOpenRow] = useState<string | null>(null);
  const toggle = useCallback((row: string) => setOpenRow((open) => (open === row ? null : row)), []);
  return [openRow, toggle];
}
