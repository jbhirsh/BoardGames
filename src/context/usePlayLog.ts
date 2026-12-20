import { useContext } from 'react';
import { PadGameContext, PlayLogContext, type PadGame, type PlayLog } from './playLogValue';

/** The owner's play log on this phone (PlayLogProvider). */
export function usePlayLog(): PlayLog {
  return useContext(PlayLogContext);
}

/** The game a pad scores for the log, or null where its results aren't kept. */
export function usePadGame(): PadGame | null {
  return useContext(PadGameContext);
}
