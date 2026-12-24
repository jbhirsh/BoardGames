import { createContext } from 'react';
import type { LoggedPlay, QueueItem } from '../utils/playQueue';

/**
 * A saved play's status (#627):
 * - sending: silent;
 * - saved: server has it (after delete: undone);
 * - queued: offline, sent later;
 * - failed: bad server answer, Try again;
 * - signin: session lapsed, awaiting sign-in;
 * - dropped: game gone, not kept;
 * - refused: breaks a rule, not kept.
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
 * A pad's game for the log: id, part ('' is the game), and whether results log (collection game,
 * owner signed in).
 */
export interface PadGame {
  gameId: string;
  part: string;
  logs: boolean;
}

/**
 * Set around pads by ScoreCalculatorPage, so New game forgets the play even while `logs` is false.
 * That avoids editing an earlier play. Null elsewhere (previews), saving nothing.
 */
export const PadGameContext = createContext<PadGame | null>(null);
