import { useEffect, useState } from 'react';
import { playFanfare } from '../client/tableSound';

/**
 * True from when `over` turns true, false for games over at load (no second party). Plays the
 * fanfare once.
 */
export function useJustWon(over: boolean): boolean {
  const [was, setWas] = useState(over);
  const [just, setJust] = useState(false);
  if (was !== over) {
    setWas(over);
    setJust(over);
  }
  useEffect(() => {
    if (just) playFanfare();
  }, [just]);
  return just;
}

/** For results shown on demand (Results sheet): true, fanfare on open. */
export function useCelebrateOnMount(won: boolean): boolean {
  useEffect(() => {
    if (won) playFanfare();
  }, [won]);
  return won;
}
