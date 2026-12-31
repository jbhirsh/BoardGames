/**
 * Turns the hero's row to the open game (#888). The turning itself (rowTurner) loads once the row is
 * up, so a first visit doesn't wait on it.
 */
import { useEffect, useEffectEvent, type RefObject } from 'react';
import { present } from '../../shared/must.ts';

export function useRowTurn(
  reelRef: RefObject<HTMLDivElement | null>,
  trackRef: RefObject<HTMLDivElement | null>,
  // Less motion asked for: a still row, which never turns.
  still: boolean,
  onStart: () => void,
) {
  const started = useEffectEvent(onStart);

  useEffect(() => {
    if (still) return;
    const reel = present(reelRef.current);
    let stop: (() => void) | undefined;
    let gone = false;
    import('./rowTurner')
      .then(({ rowTurner }) => {
        if (!gone) stop = rowTurner(reel, trackRef, () => started());
      })
      // Without it the row just stays as it is.
      .catch(() => {});
    return () => {
      gone = true;
      stop?.();
    };
  }, [reelRef, trackRef, still]);
}
