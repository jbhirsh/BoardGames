import { createContext } from 'react';
import type { LoggedPlay, QueueItem } from '../utils/playQueue';

/**
 * Where a play the page saved stands (#627), as its pad's line says it:
 *   - sending: on its way, and saying nothing yet;
 *   - saved: the server has it (or, after a delete, has let it go: undone);
 *   - queued: kept on the phone, which is offline, and sent when it's back;
 *   - failed: the server didn't answer as it should, and Try again sends it;
 *   - signin: the owner's session has lapsed, and it waits for her to sign in;
 *   - dropped: the server will never take it, as its game is gone: not kept;
 *   - refused: the server will never take it for another reason (the play
 *     breaks one of its rules): not kept either.
 */
export type PlayStatus = 'sending' | 'saved' | 'undone' | 'queued' | 'failed' | 'signin' | 'dropped' | 'refused';

export interface PlayLog {
  /** Saves a new play. */
  log: (play: LoggedPlay) => void;
  /** Replaces a play's date, part and players; its game stays. */
  edit: (play: LoggedPlay) => void;
  /** Deletes a play, or keeps it from ever being sent if it hasn't gone yet. */
  remove: (id: string) => void;
  /** Sends what's waiting again, at the owner's tap. */
  retry: () => void;
  /** Throws away everything waiting, as signing out does. */
  clear: () => void;
  /** Where play `id` stands, or undefined for one this phone has nothing to say about. */
  status: (id: string) => PlayStatus | undefined;
  /** How many saves, edits and deletes are still to send. */
  waiting: number;
  /** What is still to send, oldest first: the log page lays it over the server's plays (utils/playLog.ts). */
  pending: readonly QueueItem[];
}

/** No log: outside its provider nothing is saved or sent (a score pad's preview, a test). */
export const PlayLogContext = createContext<PlayLog>({
  log: () => {},
  edit: () => {},
  remove: () => {},
  retry: () => {},
  clear: () => {},
  status: () => undefined,
  waiting: 0,
  pending: [],
});

/**
 * The game a pad scores, for the log: its id, the part played ('' for the
 * game itself), and whether its results go to the log now: a collection
 * game, with the owner signed in.
 */
export interface PadGame {
  gameId: string;
  part: string;
  logs: boolean;
}

/**
 * Set by the score page around every pad (ScoreCalculatorPage), so New game
 * forgets the game's play even while `logs` is false (the session still being
 * asked): a play logged earlier is never edited by the next game's result.
 * Null everywhere else, a pad's preview included, so nothing there is saved.
 */
export const PadGameContext = createContext<PadGame | null>(null);
