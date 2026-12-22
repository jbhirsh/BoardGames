import type { ScorePad } from '../data/scoreCalculators';
import { safeStorage } from '../client/safeStorage';

/** Whether a saved value shows a game under way, for each kind of code pad that can switch (#575). */
const UNDER_WAY: Partial<Record<ScorePad['kind'], (saved: Record<string, unknown>) => boolean>> = {
  rounds: (s) => s.started === true || (Array.isArray(s.rounds) && s.rounds.length > 0),
  tokens: (s) =>
    s.saved === true || (Array.isArray(s.tokens) && s.tokens.some((n: unknown) => typeof n === 'number' && n > 0)),
  categories: (s) => s.saved === true,
  // A team game is only saved once it has started.
  teams: () => true,
};

/**
 * Whether this device has a game in progress on the code pad, which keeps
 * that pad showing until it is cleared: the stored pad saves under another
 * key, so switching would lose the game.
 */
export function codePadInProgress(pad: ScorePad): boolean {
  if (!('game' in pad)) return false;
  try {
    const saved: unknown = JSON.parse(safeStorage.get(`gameroom:score:${pad.game}`) ?? 'null');
    return (
      typeof saved === 'object' && saved !== null && (UNDER_WAY[pad.kind]?.(saved as Record<string, unknown>) ?? false)
    );
  } catch {
    return false;
  }
}
