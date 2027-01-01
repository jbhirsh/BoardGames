// The team pad's screens (TeamPad.tsx): its setup, a turn with its timer, and the result.
import type { ReactNode } from 'react';
import { unlockSound } from '../client/tableSound';
import { type PadIcon as Icon } from '../data/pads';
import { TEAM_PICTURES } from '../data/sheetPads';
import type { TeamGameRules } from '../data/scoreCalculators';
import type { useTableTimer } from '../hooks/useTableTimer';
import { clock, secondsLeft } from '../utils/tableTimer';
import { MAX_COUNT, MAX_TURNS, bandFor, kindsFor, type teamStanding, type TeamSave } from '../utils/teamPad';
import PadIcon from './PadIcon';
import PlayersSetup from './PlayersSetup';
import Stepper from './Stepper';
import Switch from './Switch';
import { PauseIcon, PlayIcon, ResetIcon } from './TimerIcons';
import WinBanner from './WinBanner';
import { TEAM_TEXT } from './timerClasses';
import { panelClass, quietButtonClass, wideNextClass, winGrowClass } from './scorePadClasses';
import { must } from '../../shared/must.ts';

/** Seconds left at which the timer pill turns amber and blinks. */
const WARN_SECONDS = 10;
const pillClass = 'relative flex h-8 w-29 items-stretch rounded-full text-[16px] font-semibold tabular-nums';
const pillPartClass =
  "relative flex cursor-pointer items-center justify-center after:absolute after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue";

type Standing = ReturnType<typeof teamStanding>;

/** A turn row's icon: its picture, or a glyph by where its points go. */
function turnIcon(to: 'self' | 'other' | 'minus', unit: TeamGameRules['unit'], picture?: string): Icon {
  if (picture) return { picture };
  if (to === 'other') return { glyph: 'person', tint: 'red' };
  if (to === 'minus') return { glyph: 'skull', tint: 'gray' };
  return unit === 'cards' ? { glyph: 'cards', tint: 'blue' } : { glyph: 'star', tint: 'green' };
}

export function TeamSetup({
  rules,
  setup,
  patch,
  onStart,
  base,
  preview,
  game,
  part,
}: {
  rules: TeamGameRules;
  setup: TeamSave;
  patch: (next: Partial<TeamSave>) => void;
  onStart: () => void;
  base: string;
  preview: boolean;
  game: string;
  part: string | undefined;
}) {
  const twoWay = setup.two ? rules.twoPlayer : undefined;
  return (
    <>
      <PlayersSetup
        label={preview ? undefined : 'Setup'}
        names={setup.names}
        placeholder={(i) => `${base} ${i + 1}`}
        onRename={(i, name) => patch({ names: i ? [setup.names[0], name] : [name, setup.names[1]] })}
        onStart={onStart}
        remember={setup.two}
        lines={preview ? undefined : twoWay ? twoWay.rules : rules.rules}
        slug={game}
        part={part}
        before={
          rules.twoPlayer && (
            <div className="flex min-h-8 items-center justify-between gap-3">
              <span className="text-[16px] text-text" id="tp-two">
                Two players
              </span>
              <Switch checked={setup.two} labelledBy="tp-two" onChange={(two) => patch({ two })} />
            </div>
          )
        }
        between={
          rules.target === undefined &&
          !rules.phases && (
            <div className="flex min-h-8 items-center justify-between gap-3">
              <span className="pb-px text-[16px] text-text">{twoWay ? twoWay.turnsLabel : rules.turnsLabel}</span>
              <Stepper
                value={String(setup.turns)}
                label="turns"
                onLess={setup.turns > 1 ? () => patch({ turns: setup.turns - 1 }) : undefined}
                onMore={setup.turns < MAX_TURNS ? () => patch({ turns: setup.turns + 1 }) : undefined}
              />
            </div>
          )
        }
      />
    </>
  );
}

/** The turn's countdown pill, amber and blinking in its last 10 seconds. */
export function TurnTimer({
  timer,
  running,
  preview,
}: {
  timer: ReturnType<typeof useTableTimer>;
  running: boolean;
  preview: boolean;
}) {
  const idle = timer.timer.status === 'idle';
  const done = timer.timer.status === 'done';
  const left = secondsLeft(timer.timer, timer.now);
  const warning = running && left <= WARN_SECONDS;
  const tone = done
    ? 'bg-bad-tint/12 text-error-fg'
    : warning
      ? 'animate-time-warn bg-warn-bg text-warn-fg'
      : 'bg-blue-bg text-blue';
  const verb = running ? 'Pause' : done ? 'Reset the timer' : idle ? 'Start the timer' : 'Resume the timer';
  return (
    <span role="group" aria-label="Timer" className={`${pillClass} ${tone}`}>
      <button
        type="button"
        className={`${pillPartClass} min-w-0 flex-1 gap-2 after:inset-x-0`}
        onClick={() => {
          if (!preview) unlockSound();
          if (running) timer.pause();
          else if (done) timer.reset();
          else timer.start();
        }}
      >
        {done ? <ResetIcon /> : running ? <PauseIcon thin /> : <PlayIcon thin />}
        <span className="sr-only">{verb},</span> <span>{clock(idle ? timer.timer.length : left)}</span>
      </button>
      {!idle && !done && (
        <button
          type="button"
          className={`${pillPartClass} w-9 border-l border-current/20 after:-inset-x-1.5`}
          aria-label="Reset the timer"
          onClick={timer.reset}
        >
          <ResetIcon size={12} />
        </button>
      )}
    </span>
  );
}

function roundLine(standing: Standing, { target, phases }: TeamGameRules): string {
  if (standing.tieBreak) return 'Tie-break round';
  if (phases) return `Round ${standing.round} of ${phases.length} · ${phases[standing.round - 1]}`;
  if (standing.rounds === null) return `Round ${standing.round} · to ${target}`;
  return `Round ${standing.round} of ${standing.rounds}`;
}

export function TurnPanel({
  rules,
  save,
  standing,
  shown,
  game,
  points: { own, other },
  timer,
  lastTurn,
  onBump,
  onEnd,
  onRoundDone,
}: {
  rules: TeamGameRules;
  save: TeamSave;
  standing: Standing;
  shown: string[];
  game: string;
  points: { own: number; other: number };
  timer: ReactNode;
  lastTurn: boolean;
  onBump: (i: number, by: 1 | -1) => void;
  onEnd: () => void;
  /** A game in rounds: ends this turn and the round with it. */
  onRoundDone?: () => void;
}) {
  const side = standing.turn;
  return (
    <section className={`${panelClass} flex flex-col gap-3`} aria-label="Turn">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className={`text-[16px] font-semibold ${TEAM_TEXT[side]}`}>
            <span className="min-w-0 wrap-anywhere" data-lint-input>
              {shown[side]}
            </span>
          </h2>
          <p className="text-[12px] text-text3">{roundLine(standing, rules)}</p>
        </div>
        {timer}
      </div>
      {kindsFor(rules, save.two).map((kind, i) => (
        <div key={kind.id} className="flex min-h-11 items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <PadIcon icon={turnIcon(kind.to, rules.unit, TEAM_PICTURES[game]?.[kind.label])} />
            <span className="text-[16px] text-text">
              {kind.label}
              {kind.note && (
                <span className="block text-[14px] text-text3">
                  {kind.note.replace('the other team', must(shown[1 - side]))}
                </span>
              )}
            </span>
          </span>
          <Stepper
            value={String(save.draft[i])}
            label={kind.label}
            onLess={must(save.draft[i]) > 0 ? () => onBump(i, -1) : undefined}
            onMore={must(save.draft[i]) < MAX_COUNT ? () => onBump(i, 1) : undefined}
          />
        </div>
      ))}
      <div className="flex items-center justify-between border-t-2 border-border pt-3 text-[16px] font-semibold text-text">
        <span>{save.two ? 'This turn' : `${shown[side]} gets`}</span>
        <span>
          {own >= 0 ? '+' : '−'}
          {Math.abs(own)}
        </span>
      </div>
      {!save.two && other > 0 && (
        <div className="flex items-center justify-between text-[16px]">
          <span className="text-text2">{shown[1 - side]} gets</span>
          <b className="font-semibold text-text">+{other}</b>
        </div>
      )}
      <button type="button" className={wideNextClass} onClick={onEnd}>
        {lastTurn ? 'End the game' : `End turn · ${shown[1 - side]} is next`}
      </button>
      {onRoundDone && (
        <button type="button" className={quietButtonClass} onClick={onRoundDone}>
          Deck’s done · end the round
        </button>
      )}
    </section>
  );
}

export function TeamResult({
  rules,
  two,
  shown,
  standing,
  preview,
  celebrate,
}: {
  rules: TeamGameRules;
  two: boolean;
  shown: string[];
  standing: Standing;
  preview: boolean;
  celebrate: boolean;
}) {
  const margin = Math.abs(standing.scores[0] - standing.scores[1]);
  const noun = margin === 1 ? rules.unit.slice(0, -1) : rules.unit;
  // "won" reads right for any name, plural or not.
  const winLine = `${shown[standing.winner]} won.`;
  // The rulebook's ratings name the team; the two-player way names the player instead.
  const band = rules.bands ? bandFor(rules.bands, standing.total) : '';
  const rating = two ? band.replace(/^(?:This )?Team /, `${shown[0]} `) : band;
  return (
    <section aria-label="Result" className={`max-sm:mt-9 max-sm:mb-6 ${winGrowClass}`} data-win>
      <WinBanner
        silent={preview}
        celebrate={celebrate}
        headline={two ? rating : winLine}
        detail={
          two ? undefined : (
            <>
              <span className="block">{`by ${margin} ${noun}`}</span>
              {rules.bands && <span className="block">{rating}</span>}
            </>
          )
        }
        // Two players play as one team, and share its rating: both are its winners.
        result={[0, 1].map((i) => ({
          name: must(shown[i]),
          score: must(standing.scores[i]),
          won: two || standing.winner === i,
        }))}
      />
    </section>
  );
}
