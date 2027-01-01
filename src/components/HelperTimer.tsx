import { useState, type ReactNode } from 'react';
import { playEnd, unlockSound } from '../client/tableSound';
import { HelperTimerContext } from '../context/helperTimerValue';
import { useGames } from '../context/useGames';
import { tableFactsOf, timerNameOf } from '../data/gameCards';
import { useTableTimer } from '../hooks/useTableTimer';
import { useStoredPadTurn } from '../hooks/useStoredPadTurn';
import { useTimerTeams } from '../hooks/useTimerTeams';
import { useWakeLock } from '../hooks/useWakeLock';
import { markTimer } from '../utils/markTimer';
import type { PadTurn } from '../utils/teamPad';
import { clock, secondsLeft } from '../utils/tableTimer';
import { TimeAnnouncer, TimeUpScreen } from './TableTimer';
import { InlineTimer, TimerWord } from './TimerWords';

/**
 * The Rule Helper's one countdown (#912), for a tab with a turn length. The Timer tab, a rule's
 * timer and a team calculator all show it. Time's up covers whichever is open.
 *
 * It is saved as the timer page's (/timer/:slug) is. Its children are drawn the same without a
 * turn length. So the helper keeps its state while the cards load.
 */
export default function HelperTimer({
  slug,
  part,
  onOpenTab,
  children,
}: {
  slug: string;
  part: string | undefined;
  onOpenTab: () => void;
  children: ReactNode;
}) {
  const { cards } = useGames();
  const facts = tableFactsOf(cards, slug, part);
  const saved = timerNameOf(cards, slug, part) ?? null;
  const seconds = facts.turnSeconds ?? 60;
  const timer = useTableTimer(saved && `timer:${saved}`, seconds, playEnd);
  const own = useTimerTeams(saved, facts);
  // A pad's game moves its own turns, so no Teams setting or Next team while one is on.
  const [followed, follow] = useState<PadTurn | null>(null);
  // Before its pad is opened, the saved game says the turn.
  const stored = useStoredPadTurn(slug, part);
  const padTurn = followed ?? stored;
  const teams = padTurn
    ? { team: padTurn.team, count: 2, names: padTurn.names, onTeams: undefined, next: undefined }
    : own;
  const state = timer.timer;
  useWakeLock(state.status === 'running');
  const time = clock(state.status === 'done' ? 0 : secondsLeft(state, timer.now));
  const toggle = () => {
    if (state.status === 'running') return timer.pause();
    unlockSound();
    timer.start();
  };
  const rules = { mark: markTimer, Word: TimerWord, Inline: InlineTimer };
  const value = saved === null ? null : { timer, time, seconds, teams, follow, toggle, openTab: onOpenTab, ...rules };
  return (
    <HelperTimerContext value={value}>
      {children}
      {saved !== null && <TimeAnnouncer timer={timer} />}
      {state.status === 'done' && (
        <TimeUpScreen
          team={{ number: teams.team, name: teams.names?.[teams.team - 1] ?? `Team ${teams.team}` }}
          onReset={timer.reset}
          onNextTeam={
            padTurn
              ? undefined
              : () => {
                  timer.reset();
                  own.next();
                }
          }
        />
      )}
    </HelperTimerContext>
  );
}
