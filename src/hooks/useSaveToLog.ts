import { useCallback, useEffect, useState } from 'react';
import { safeStorage } from '../client/safeStorage';
import { usePadGame, usePlayLog } from '../context/usePlayLog';
import type { PadGame, PlayStatus } from '../context/playLogValue';
import { localDay, PLAY_NAME_MAX, type LoggedPlay, type LoggedPlayer } from '../utils/playQueue';

/**
 * A pad's play: phone-made id, day, sent players, and Undo. Per game and part until New game
 * (useNewPlay), so reshown results edit rather than duplicate.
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
 * Saves a result to the owner's log (#627) when the win shows, and edits it while shown. `pad`
 * (PadGameContext) exists only where logging. Undone plays stay off until New game.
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
  // Names as the log accepts: trimmed, blank by seat, box-length. Trimmed again after cutting, as
  // trailing spaces are refused.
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
