import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { PadGameContext, PlayLogContext, type PadGame, type PlayLog } from '../../context/playLogValue';
import type { LoggedPlay } from '../../utils/playQueue';

/** A play log that sends nothing and records each save, edit and delete (#627). */
export function fakeLog() {
  return {
    log: vi.fn<(play: LoggedPlay) => void>(),
    edit: vi.fn<(play: LoggedPlay) => void>(),
    remove: vi.fn<(id: string) => void>(),
    retry: vi.fn(),
    clear: vi.fn(),
    status: () => undefined,
    waiting: 0,
    pending: [],
  } satisfies PlayLog;
}

/** `ui` as the score page has a pad for the owner: its results kept for `pad`'s game, by `log`. */
export function withPadLog(ui: ReactNode, log: PlayLog, pad: PadGame = { gameId: 'azul', part: '', logs: true }) {
  return (
    <PlayLogContext.Provider value={log}>
      <PadGameContext.Provider value={pad}>{ui}</PadGameContext.Provider>
    </PlayLogContext.Provider>
  );
}

/** The players of each play `log` saved, in order. */
export const savedPlayers = (log: ReturnType<typeof fakeLog>) => log.log.mock.calls.map(([play]) => play.players);
