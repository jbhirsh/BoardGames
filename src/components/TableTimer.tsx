import { useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { playEnd, unlockSound } from '../client/tableSound';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useScrollLock } from '../hooks/useScrollLock';
import { useTableTimer } from '../hooks/useTableTimer';
import { LENGTH_STEP, MAX_LENGTH, MIN_LENGTH, announces, clock, fractionLeft, secondsLeft } from '../utils/tableTimer';
import { MAX_TEAMS, MIN_TEAMS, turnOrder } from '../utils/turns';
import SheetFrame from './SheetFrame';
import { ClockIcon, ListIcon, NextIcon, PauseIcon, PeopleIcon, PlayIcon, ResetIcon } from './TimerIcons';
import { iconChipClass, panelClass, timerMainClass, timerQuietClass } from './timerClasses';
import { teamClass, teamInkClass } from './firstPlayer/panelTypes';
import Stepper from './Stepper';
import { present } from '../../shared/must.ts';

export interface TableTimerProps {
  /** The card's turn length, in seconds. A length set by hand is kept until this changes. */
  seconds: number;
  /** Where the timer's state and settings are kept in localStorage. */
  storageKey: string;
  /** The team whose turn it is (from 1), with how many there are; none for a timer with no teams. */
  team?: number;
  teams?: number;
  /** The teams' own names, for a game that has them; otherwise Team 1, Team 2 and so on. */
  teamNames?: readonly string[];
  /** Called with the new count when the settings change the teams; the settings show no Teams row without it. */
  onTeams?: (teams: number) => void;
  /** Called by Next team, from the timer or from the time's-up screen. */
  onNextTeam?: () => void;
  /** Called once when a turn runs out. */
  onEnd?: () => void;
  /**
   * The Rule Helper's countdown (#912), which this then draws in its tab. Its owner keeps the sound,
   * the red screen and the spoken steps, as the tab may be hidden. `storageKey` is then ignored.
   */
  shared?: ReturnType<typeof useTableTimer>;
}

const lengthWords = (seconds: number) => clock(seconds);

/** The time in a cell for each digit, so a narrow 1 doesn't pull the ink off the ring's middle. */
function Digits({ time }: { time: string }) {
  return (
    <>
      {[...time].map((ch, i) =>
        ch === ':' ? (
          <span key={i} className="inline-block w-[0.3em] text-center">
            :
          </span>
        ) : (
          <span key={i} className="inline-block w-[0.62em] text-center">
            {ch}
          </span>
        ),
      )}
    </>
  );
}

/** The dial: a ring that empties with the time, and the time in its middle. */
function Dial({
  fraction,
  time,
  sub,
  light = false,
  idle = false,
  fit = false,
}: {
  fraction: number;
  time: string;
  sub?: string;
  /** White on the red time's-up screen. */
  light?: boolean;
  idle?: boolean;
  /** Also no taller than its tab leaves room for (#912). */
  fit?: boolean;
}) {
  const r = 150;
  const c = 2 * Math.PI * r;
  let digits = 'text-text';
  if (light) digits = 'text-on-fill';
  else if (idle) digits = 'text-text2';
  return (
    <div
      className={`@container relative mx-auto aspect-square w-full ${fit ? 'max-w-[min(340px,100cqh-164px)]' : 'max-w-85'}`}
    >
      <svg viewBox="0 0 340 340" className="absolute inset-0 size-full" aria-hidden>
        <circle
          cx="170"
          cy="170"
          r={r}
          fill="none"
          strokeWidth="16"
          className={light ? 'stroke-on-fill/30' : 'stroke-bg2'}
        />
        {fraction > 0 && (
          <circle
            cx="170"
            cy="170"
            r={r}
            fill="none"
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray={`${c * fraction} ${c}`}
            transform="rotate(-90 170 170)"
            className={light ? 'stroke-on-fill' : 'stroke-blue'}
          />
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        {/* 96px is a Jess-approved display override; it shrinks with the ring so zoomed digits fit. */}
        <span
          role="timer"
          aria-label={time}
          data-lint-ok="on-screen: Jess 2026-12-21 said to skip the big timer digits, as the 200% test doubles their size but not the ring, which page zoom shrinks with them; hidden-part: the same exception; overlapping: the same exception"
          className={`block text-[min(96px,28.6cqw)] leading-none font-bold tracking-[-0.02em] whitespace-nowrap ${digits}`}
        >
          <Digits time={time} />
        </span>
        {sub && <div className="mt-2 text-[16px] font-bold">{sub}</div>}
      </div>
    </div>
  );
}

/** A team's dot, in the colour the pickers and score pads give that team (team 1 is the blue one). */
function TeamDot({ team }: { team: number }) {
  return <span className={`size-2 rounded-full ${teamClass(team - 1)}`} />;
}

function Row({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <span>
        {label}
        {note && <div className="text-[12px] text-text2">{note}</div>}
      </span>
      {children}
    </div>
  );
}

/** The red screen at the end of a turn, for the team that was playing where there are teams. */
function TimeUp({
  ref,
  id,
  team,
  onReset,
  onNextTeam,
}: {
  ref: Ref<HTMLDivElement>;
  id: string;
  team: { number: number; name: string } | undefined;
  onReset: () => void;
  onNextTeam: (() => void) | undefined;
}) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alertdialog"
      aria-modal="true"
      aria-label="Time's up"
      aria-describedby={team ? id : undefined}
      className="fixed inset-0 z-1000 flex animate-time-up flex-col gap-4 bg-danger-fill px-5 pt-14 pb-10 text-on-fill"
    >
      {team && (
        <span
          id={id}
          className="inline-flex h-8 items-center gap-2 self-start rounded-full bg-black/25 px-3 text-[14px] font-semibold"
        >
          <TeamDot team={team.number} />
          {team.name} is done
        </span>
      )}
      <div className="flex flex-1 items-center justify-center rounded-panel border border-on-fill/30 p-4">
        <Dial fraction={0} time="0:00" sub="Time's up" light />
      </div>
      <div className={`grid gap-3 ${team && onNextTeam ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          type="button"
          data-focus-target
          onClick={onReset}
          className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-on-fill text-[14px] font-semibold text-danger-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-fill"
        >
          <ResetIcon />
          Reset
        </button>
        {team && onNextTeam && (
          <button
            type="button"
            onClick={onNextTeam}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-on-fill text-[14px] font-semibold text-danger-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-fill"
          >
            <NextIcon />
            Next team
          </button>
        )}
      </div>
    </div>
  );
}

/** The turn's length, which only a timer not yet started can change, and the number of teams. */
function TimerSettings({
  length,
  isIdle,
  onLength,
  teams,
  onTeams,
  onClose,
}: {
  length: number;
  isIdle: boolean;
  onLength: (seconds: number) => void;
  teams: number | undefined;
  onTeams: ((teams: number) => void) | undefined;
  onClose: () => void;
}) {
  return (
    <SheetFrame title="Timer settings" onClose={onClose}>
      <Row label="Turn length" note={isIdle ? undefined : 'Reset to change it'}>
        <Stepper
          value={lengthWords(length)}
          label="turn length"
          onLess={isIdle && length > MIN_LENGTH ? () => onLength(length - LENGTH_STEP) : undefined}
          onMore={isIdle && length < MAX_LENGTH ? () => onLength(length + LENGTH_STEP) : undefined}
        />
      </Row>
      {teams !== undefined && onTeams && (
        <Row label="Teams">
          <Stepper
            value={String(teams)}
            label="teams"
            onLess={teams > MIN_TEAMS ? () => onTeams(teams - 1) : undefined}
            onMore={teams < MAX_TEAMS ? () => onTeams(teams + 1) : undefined}
          />
        </Row>
      )}
    </SheetFrame>
  );
}

/** The screen reader hears the time at the announced steps only. */
export function TimeAnnouncer({ timer }: { timer: ReturnType<typeof useTableTimer> }) {
  const { status } = timer.timer;
  const left = secondsLeft(timer.timer, timer.now);
  let heard = '';
  if (status === 'done') heard = "Time's up";
  else if (status === 'running' && announces(left)) heard = `${left} seconds left`;
  return (
    <div className="sr-only" aria-live="polite">
      {heard}
    </div>
  );
}

/**
 * The red screen over the page when a turn ends. It is modal: the page behind is inert. It takes
 * the focus, so a screen reader hears it. Closing hands focus back, or to `fallback`.
 */
export function TimeUpScreen({
  team,
  onReset,
  onNextTeam,
  fallback,
}: {
  team: { number: number; name: string } | undefined;
  onReset: () => void;
  /** Left out where something else moves the turn on, as a score pad does. */
  onNextTeam?: () => void;
  fallback?: { readonly current: HTMLElement | null };
}) {
  const timeUp = useRef<HTMLDivElement>(null);
  const doneId = useId();
  // This effect is ahead of useDialogFocus, to read what had the focus.
  useLayoutEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;
    const opener = present(document.activeElement);
    const other = fallback?.current;
    root.inert = true;
    return () => {
      // Usable again first, as nothing inert takes focus. Only a sheet's control is sure to still be
      // there: the timer's own Reset goes as the turn resets.
      root.inert = false;
      const back = opener.closest('[role="dialog"]') ? (opener as HTMLElement) : (other ?? (opener as HTMLElement));
      back.focus({ preventScroll: true });
    };
  }, [fallback]);
  useScrollLock(true);
  // Escape closes it, as Reset does.
  useDialogFocus(timeUp, true, onReset);
  return createPortal(
    <TimeUp ref={timeUp} id={doneId} team={team} onReset={onReset} onNextTeam={onNextTeam} />,
    document.body,
  );
}

/**
 * The table timer (#422), embeddable: the page gives length, storage and turn. State keeps the end
 * time, so hidden pages show "Time's up" on return. Red pulse, steady with reduced motion; beep
 * unlocked by Start. Screen readers hear key seconds.
 */
export default function TableTimer({
  seconds,
  storageKey,
  team,
  teams,
  teamNames,
  onTeams,
  onNextTeam,
  onEnd,
  shared,
}: TableTimerProps) {
  const [sheet, setSheet] = useState<'settings' | 'order' | null>(null);
  const own = useTableTimer(shared ? null : storageKey, seconds, () => {
    playEnd();
    onEnd?.();
  });
  const timer = shared ?? own;
  const { start, pause, reset, setLength } = timer;
  const state = timer.timer;
  const left = secondsLeft(state, timer.now);
  const running = state.status === 'running';
  const done = state.status === 'done';
  const isIdle = state.status === 'idle';
  const time = clock(done ? 0 : left);
  const hasTeams = team !== undefined && teams !== undefined;
  const teamName = (n: number) => teamNames?.[n - 1] ?? `Team ${n}`;
  const main = useRef<HTMLButtonElement>(null);

  function toggle() {
    if (running) {
      pause();
      return;
    }
    unlockSound();
    start();
  }
  function nextTeam() {
    reset();
    onNextTeam?.();
  }

  return (
    <>
      <div
        className={
          shared
            ? 'relative flex min-h-full flex-col items-center justify-center p-4 pt-14'
            : `${panelClass} items-center justify-center pt-16! sm:min-h-0 sm:flex-none`
        }
      >
        <div className="absolute inset-x-4 top-4 z-10 flex items-center justify-between gap-2">
          {hasTeams ? (
            <button
              type="button"
              onClick={() => setSheet('order')}
              aria-haspopup="dialog"
              aria-label={`${teamName(team)}'s turn. Show the turn order`}
              className={`relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full pr-2.5 pl-3.5 text-[14px] font-semibold shadow-(--shadow-sm) after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${teamClass(team - 1)} ${teamInkClass(team - 1, 'text')}`}
            >
              {teamName(team)}
              <ListIcon />
            </button>
          ) : (
            <span />
          )}
          <span className="flex items-center gap-2">
            <button
              type="button"
              className={iconChipClass}
              onClick={() => setSheet('settings')}
              aria-haspopup="dialog"
              aria-label={`Turn length ${lengthWords(state.length)}. Change settings`}
            >
              <ClockIcon />
              {lengthWords(state.length)}
            </button>
            {hasTeams && (
              <button
                type="button"
                className={iconChipClass}
                onClick={() => setSheet('settings')}
                aria-haspopup="dialog"
                aria-label={`${teams} teams. Change settings`}
              >
                <PeopleIcon />
                {teams}
              </button>
            )}
          </span>
        </div>
        <Dial fraction={isIdle ? 1 : fractionLeft(state, timer.now)} time={time} idle={isIdle} fit={Boolean(shared)} />
        {!shared && <TimeAnnouncer timer={timer} />}
        <div className="mt-4 flex w-full items-center gap-3">
          <button ref={main} type="button" className={`${timerMainClass} w-auto! flex-1 shrink!`} onClick={toggle}>
            {running ? <PauseIcon /> : <PlayIcon />}
            {running ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start'}
          </button>
          {!isIdle && (
            <button type="button" className={`${timerQuietClass} w-auto! shrink-0 px-5!`} onClick={reset}>
              <ResetIcon />
              Reset
            </button>
          )}
        </div>
      </div>
      {done && !shared && (
        <TimeUpScreen
          team={hasTeams ? { number: team, name: teamName(team) } : undefined}
          onReset={reset}
          onNextTeam={nextTeam}
          fallback={main}
        />
      )}
      {sheet === 'settings' && (
        <TimerSettings
          length={state.length}
          isIdle={isIdle}
          onLength={setLength}
          teams={hasTeams ? teams : undefined}
          onTeams={onTeams}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'order' && hasTeams && (
        <SheetFrame title="Turn order" onClose={() => setSheet(null)}>
          {turnOrder(team, teams).map((turn, i) => (
            <div
              key={i}
              className={`flex min-h-14 items-center justify-between rounded-xl border px-4 ${turn === 'now' ? 'border-blue bg-blue/12' : 'border-border bg-bg2'}`}
            >
              <span className="flex items-center gap-3">
                <TeamDot team={i + 1} />
                <b>{teamName(i + 1)}</b>
              </span>
              <span className={`text-[14px] ${turn === 'now' ? 'text-text' : 'text-text2'}`}>
                {turn === 'now' ? 'Playing now' : turn === 'next' ? 'Up next' : 'Played'}
              </span>
            </div>
          ))}
          {/* The helper's countdown has no next team while a score pad moves the turns. */}
          {(!shared || onNextTeam) && (
            <button
              type="button"
              className={timerQuietClass}
              onClick={() => {
                setSheet(null);
                nextTeam();
              }}
            >
              <NextIcon />
              Next team
            </button>
          )}
          <button type="button" className={timerQuietClass} onClick={() => setSheet(null)}>
            Done
          </button>
        </SheetFrame>
      )}
    </>
  );
}
