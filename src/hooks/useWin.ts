import { useEffect, useState } from 'react';
import { playFanfare } from '../client/tableSound';

/**
 * Whether a game has just been won on this page: true from the moment
 * `over` turns true, false for a game that was already over when the page
 * opened (a reload shows the result without a second party). Plays the
 * fanfare once as it turns.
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

/** For a result that appears when the page shows it (a Results sheet): true, with the fanfare once as it opens. */
export function useCelebrateOnMount(won: boolean): boolean {
  useEffect(() => {
    if (won) playFanfare();
  }, [won]);
  return won;
}
