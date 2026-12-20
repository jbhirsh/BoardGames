import { useCallback, useEffect, useState } from 'react';
import { safeStorage } from '../client/safeStorage';
import { usePadGame, usePlayLog } from '../context/usePlayLog';
import type { PadGame, PlayStatus } from '../context/playLogValue';
import { localDay, PLAY_NAME_MAX, type LoggedPlay, type LoggedPlayer } from '../utils/playQueue';

/**
 * A pad's play: the id the phone made for it, the day it was saved, the
 * players as last sent, and whether the owner took it off the log (Undo).
 * One for each game and part, kept until the pad starts a new game
 * (useNewPlay), so the same game's result, shown again after a reload or a
 * round fixed, edits its play rather than logging a second one.
 */
interface PadPlay {
  id: string;
  playedOn: string;
  sent: string;
  undone: boolean;
}

const PREFIX = 'gameroom:plays:current:';
const keyOf = (gameId: string, part: string) => `${PREFIX}${gameId}/${part}`;

/** Forgets every pad's play, and the names in it, as signing out does. */
export function forgetPadPlays(): void {
  try {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith(PREFIX)) safeStorage.remove(key);
  } catch {
    // Storage can't be read: nothing was kept in it either.
  }
}

function readPlay(key: string): PadPlay | null {
  try {
    const r = JSON.parse(safeStorage.get(key) ?? 'null') as Record<string, unknown>;
    return typeof r.id === 'string' &&
      typeof r.playedOn === 'string' &&
      typeof r.sent === 'string' &&
      typeof r.undone === 'boolean'
      ? (r as unknown as PadPlay)
      : null;
  } catch {
    // Nothing kept, or nothing of ours: a null throws on its fields.
    return null;
  }
}

/**
 * For a pad's New game: forgets its play, so the next result is a new one.
 * Nothing where the pad's results aren't kept.
 */
export function useNewPlay(): () => void {
  const pad = usePadGame();
  const key = pad && keyOf(pad.gameId, pad.part);
  return useCallback(() => {
    if (key) safeStorage.remove(key);
  }, [key]);
}

export interface SavedToLog {
  /** Where the play stands, or undefined while there's none to say (no result yet). */
  status: PlayStatus | undefined;
  /** Takes the play off the log. */
  undo: () => void;
  /** Sends what's waiting again. */
  retry: () => void;
  /** Whether the owner took the play off the log, so what's waiting is that. */
  undone: boolean;
}

/**
 * Saves a pad's result to the owner's log (#627) the moment its win shows,
 * and keeps the play in step after: a score changed while the win still
 * shows edits the same play. `pad` is the score page's PadGameContext,
 * drawn only where it logs (a collection game, the owner signed in); a pad's
 * preview has none. A play the owner undid stays off the log until New game.
 */
export function useSaveToLog(pad: PadGame, players: readonly LoggedPlayer[]): SavedToLog {
  const log = usePlayLog();
  const { gameId, part } = pad;
  const key = keyOf(gameId, part);
  // The pad's play as this banner found it, or a new one, not kept until it's logged.
  const [play] = useState<PadPlay>(
    () => readPlay(key) ?? { id: crypto.randomUUID(), playedOn: localDay(new Date()), sent: '', undone: false },
  );
  const [undone, setUndone] = useState(play.undone);
  // As the log takes a name: trimmed, a blank one by its seat, and no longer than a pad's box allows.
  // Trimmed again after the cut, as one that ends on a space would be refused.
  const tidy = players.map((p, i) => ({
    ...p,
    name: p.name.trim().slice(0, PLAY_NAME_MAX).trim() || `Player ${i + 1}`,
  }));
  const sent = JSON.stringify(tidy);

  useEffect(() => {
    const kept = readPlay(key);
    if (kept?.undone || kept?.sent === sent) return;
    const logged: LoggedPlay = {
      id: play.id,
      gameId,
      part,
      playedOn: play.playedOn,
      players: JSON.parse(sent) as LoggedPlayer[],
    };
    safeStorage.set(key, JSON.stringify({ ...play, sent }));
    if (kept) log.edit(logged);
    else log.log(logged);
  }, [key, gameId, part, play, sent, log]);

  const undo = useCallback(() => {
    safeStorage.set(key, JSON.stringify({ ...(readPlay(key) ?? play), undone: true }));
    setUndone(true);
    log.remove(play.id);
  }, [key, play, log]);

  // Only what this visit did: a play saved or undone on an earlier one says nothing again.
  return { status: log.status(play.id), undo, retry: log.retry, undone };
}
