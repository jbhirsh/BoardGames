import { useEffect, useState } from 'react';
import { playEnd, unlockSound } from '../client/tableSound';
import { safeStorage } from '../client/safeStorage';
import { TEAM_GAMES, type TeamGameId } from '../data/scoreCalculators';
import { useTableTimer } from '../hooks/useTableTimer';
import { clock, secondsLeft } from '../utils/tableTimer';
import {
  MAX_COUNT,
  MAX_TURNS,
  bandFor,
  emptyTurn,
  freshSave,
  kindsFor,
  readTeamSave,
  teamStanding,
  turnPoints,
  type TeamSave,
} from '../utils/teamPad';
import { ScoreIcon } from './ScoreIcons';
import ScoringRules from './ScoringRules';
import Stepper from './Stepper';
import { PauseIcon, PlayIcon, ResetIcon } from './TimerIcons';
import WinBanner from './WinBanner';
import { useJustWon } from '../hooks/useWin';
import { TEAM_COLOURS } from './timerClasses';
import { finishedNewGameClass, nameInputClass, panelClass, quietButtonClass, wideNextClass } from './scorePadClasses';

const resetClass =
  "relative grid size-8 cursor-pointer place-items-center rounded-full border border-border2 text-text after:absolute after:-inset-2 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";
const startClass =
  "relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-blue-fill pr-3.5 pl-3 text-[16px] font-semibold text-on-fill tabular-nums after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";
const dotClass = 'grid size-4.5 flex-none place-items-center';

/** A team's colour dot, nudged up a pixel so it sits on the name's cap-height middle. */
function Dot({ side }: { side: number }) {
  return (
    <span className={dotClass} aria-hidden="true">
      <span className={`size-2.5 -translate-y-px rounded-full ${TEAM_COLOURS[side]}`} />
    </span>
  );
}

function load(game: TeamGameId): TeamSave | null {
  try {
    return readTeamSave(game, JSON.parse(safeStorage.get(`gameroom:score:${game}`) ?? 'null'));
  } catch {
    return null;
  }
}

/**
 * The pad for Taboo, Poetry for Neanderthals and Caroling Charades
 * (TEAM_GAMES in data/scoreCalculators.ts says how each is scored;
 * utils/teamPad.ts scores it). Top to bottom:
 *   - Setup, until Start: the names (faded placeholders to type over), the
 *     turns each team plays, and for Poetry a switch to its two-player way
 *     (one slate, each player the Poet in turn, a rating by the total).
 *   - The scoreboard: the two teams' scores, the team whose turn it is
 *     outlined.
 *   - The turn: the table timer's Start and Reset, a stepper for each kind
 *     of point, what the turn comes to for each team, and End turn, which
 *     hands the turn on. Points can still be added after the timer ends.
 *   - Scoring Rules, a closed card with the rulebook pages.
 *   - The result: a banner (the crown stays on the winning team's pill),
 *     with the total beneath; New game starts over at the setup.
 * Equal turns end it: most points wins and a tie is one more turn each.
 * The game in progress is kept in localStorage.
 */
export default function TeamPad({ game }: { game: TeamGameId }) {
  const rules = TEAM_GAMES[game];
  const [save, setSave] = useState<TeamSave | null>(() => load(game));
  // The setup's own fields, until Start.
  const [draftSetup, setDraftSetup] = useState<TeamSave>(() => freshSave(rules));
  const timer = useTableTimer(`gameroom:timer:${game}`, rules.seconds, playEnd);

  useEffect(() => {
    if (save) safeStorage.set(`gameroom:score:${game}`, JSON.stringify(save));
    else safeStorage.remove(`gameroom:score:${game}`);
  }, [game, save]);

  const two = (save ?? draftSetup).two;
  const view = save ?? draftSetup;
  const standing = teamStanding(rules, two, view.turns, view.log);
  const celebrate = useJustWon(save !== null && standing.over);
  const base = two ? 'Player' : 'Team';
  const shown = [0, 1].map((i) => view.names[i].trim() || `${base} ${i + 1}`);

  if (!save) {
    const setup = draftSetup;
    const patch = (next: Partial<TeamSave>) => setDraftSetup((prev) => ({ ...prev, ...next }));
    const label = two && rules.twoPlayer ? rules.twoPlayer.turnsLabel : rules.turnsLabel;
    return (
      <>
        <section className="flex flex-col gap-2" aria-label="Setup">
          {rules.twoPlayer && (
            <div className="flex min-h-8 items-center justify-between gap-3">
              <span className="text-[16px] text-text" id="tp-two">
                Two players
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={setup.two}
                aria-labelledby="tp-two"
                onClick={() => patch({ two: !setup.two, draft: emptyTurn(rules, !setup.two) })}
                className={`relative h-6 w-10 flex-none cursor-pointer rounded-full after:absolute after:-inset-2.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${setup.two ? 'bg-blue-fill' : 'bg-bg3'}`}
              >
                <span
                  className={`absolute top-0.5 size-5 rounded-full bg-on-fill [transition:left_0.15s] ${setup.two ? 'left-4.5' : 'left-0.5'}`}
                />
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {[0, 1].map((i) => (
              <input
                key={i}
                className={`${nameInputClass} w-full min-w-0 text-left placeholder:text-text3`}
                type="text"
                aria-label={`${base} ${i + 1} name`}
                placeholder={`${base} ${i + 1}`}
                value={setup.names[i]}
                maxLength={24}
                onChange={(e) =>
                  patch({ names: i ? [setup.names[0], e.target.value] : [e.target.value, setup.names[1]] })
                }
              />
            ))}
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <span className="pb-px text-[16px] text-text">{label}</span>
            <Stepper
              value={String(setup.turns)}
              label="turns"
              onLess={setup.turns > 1 ? () => patch({ turns: setup.turns - 1 }) : undefined}
              onMore={setup.turns < MAX_TURNS ? () => patch({ turns: setup.turns + 1 }) : undefined}
            />
          </div>
          <button
            type="button"
            className={wideNextClass}
            onClick={() => setSave({ ...setup, draft: emptyTurn(rules, setup.two) })}
          >
            Start
          </button>
        </section>
        <ScoringRules lines={setup.two && rules.twoPlayer ? rules.twoPlayer.rules : rules.rules} slug={game} />
      </>
    );
  }

  const kinds = kindsFor(rules, save.two);
  const { own, other } = turnPoints(rules, save.two, save.draft);
  const side = standing.turn;
  const noun = (n: number) => (n === 1 ? rules.unit.replace(/s$/, '') : rules.unit);
  const running = timer.timer.status === 'running';
  const idle = timer.timer.status === 'idle';
  const done = timer.timer.status === 'done';
  const time = clock(idle ? rules.seconds : secondsLeft(timer.timer, timer.now));
  const bump = (i: number, by: 1 | -1) =>
    setSave({ ...save, draft: save.draft.map((n, j) => (j === i ? Math.min(MAX_COUNT, Math.max(0, n + by)) : n)) });
  const lastTurn = standing.over ? false : save.two && save.log.length === 2 * save.turns - 1;

  function endTurn() {
    if (!save) return;
    unlockSound();
    timer.reset();
    setSave({ ...save, log: [...save.log, save.draft], draft: emptyTurn(rules, save.two) });
  }

  /** Takes the last turn back: its counts return to the steppers to change and end again. */
  function undoTurn() {
    if (!save || save.log.length === 0) return;
    timer.reset();
    setSave({ ...save, log: save.log.slice(0, -1), draft: save.log[save.log.length - 1] });
  }

  function newGame() {
    if (save && save.log.length > 0 && !standing.over && !window.confirm('Clear every score and start a new game?'))
      return;
    timer.reset();
    if (save) setDraftSetup({ ...save, log: [], draft: emptyTurn(rules, save.two) });
    else setDraftSetup(freshSave(rules));
    setSave(null);
  }

  const winLine =
    standing.winner < 0
      ? ''
      : `${shown[standing.winner]} won by ${Math.abs(standing.scores[0] - standing.scores[1])} ${noun(Math.abs(standing.scores[0] - standing.scores[1]))}.`;
  // The rulebook's ratings name the team; the two-player way names the player instead.
  const band = rules.bands ? bandFor(rules.bands, standing.total) : '';
  const rating = save.two ? band.replace(/^This Team /, `${shown[0]} `).replace(/^Team /, `${shown[0]} `) : band;
  const lines = save.two && rules.twoPlayer ? rules.twoPlayer.rules : rules.rules;

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3">
        {[0, 1].map((i) => {
          const crown = standing.over && !save.two && standing.winner === i;
          const active = !standing.over && side === i;
          return (
            <div
              key={i}
              className={`flex min-w-0 items-center justify-between gap-2 rounded-panel border px-4 py-2.5 ${active ? 'border-blue bg-blue/12' : 'border-border bg-surface'}`}
            >
              <span className="flex min-w-0 items-center gap-1.5 text-[16px] font-semibold text-text">
                {crown ? <ScoreIcon kind="winner" className="size-4.5 flex-none text-award-fg" /> : <Dot side={i} />}
                <span className="min-w-0 wrap-anywhere">{shown[i]}</span>
              </span>
              <span
                className="flex-none text-[30px] leading-none font-bold text-blue tabular-nums"
                aria-label={`${shown[i]}: ${standing.scores[i]}`}
              >
                {standing.scores[i]}
              </span>
            </div>
          );
        })}
      </div>

      {standing.over ? (
        <section aria-label="Result">
          <WinBanner
            celebrate={celebrate}
            headline={save.two ? rating : winLine}
            detail={save.two || !rules.bands ? undefined : rating}
          />
        </section>
      ) : (
        <section className={`${panelClass} flex flex-col gap-3`} aria-label="Turn">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="flex items-center gap-1.5 text-[16px] font-semibold text-text">
                <Dot side={side} />
                <span className="min-w-0 wrap-anywhere">{shown[side]}</span>
              </h3>
              <p className="pl-6 text-[12px] text-text3">
                {standing.round > view.turns ? 'Tie-break round' : `Round ${standing.round} of ${standing.rounds}`}
              </p>
            </div>
            <span className="flex flex-none items-center gap-3">
              <button
                type="button"
                className={startClass}
                aria-label={
                  running ? 'Pause' : done ? "Time's up, start again" : idle ? 'Start the timer' : 'Resume the timer'
                }
                onClick={() => {
                  unlockSound();
                  if (running) timer.pause();
                  else if (done) timer.reset();
                  else timer.start();
                }}
              >
                {running ? <PauseIcon /> : <PlayIcon />}
                {running ? 'Pause' : done ? "Time's up" : idle ? 'Start' : 'Resume'}{' '}
                <span className="font-normal">{time}</span>
              </button>
              {!idle && (
                <button type="button" className={resetClass} aria-label="Reset the timer" onClick={timer.reset}>
                  <ResetIcon />
                </button>
              )}
            </span>
          </div>
          {kinds.map((kind, i) => (
            <div key={kind.id} className="flex min-h-11 items-center justify-between gap-3">
              <span className="text-[16px] text-text">
                {kind.label}
                <span className="block text-[12px] text-text3">
                  {kind.note.replace('the other team', shown[1 - side])}
                </span>
              </span>
              <Stepper
                value={String(save.draft[i])}
                label={kind.label}
                onLess={save.draft[i] > 0 ? () => bump(i, -1) : undefined}
                onMore={save.draft[i] < MAX_COUNT ? () => bump(i, 1) : undefined}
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
          <button type="button" className={wideNextClass} onClick={endTurn}>
            {lastTurn ? 'End the game' : `End turn · ${shown[1 - side]} is next`}
          </button>
        </section>
      )}

      {!standing.over && <ScoringRules lines={lines} slug={game} />}
      <div className="mt-3 flex gap-3 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        {save && save.log.length > 0 && (
          <button type="button" className={`${quietButtonClass} flex-1`} onClick={undoTurn}>
            Undo last turn
          </button>
        )}
        <button
          type="button"
          className={standing.over ? finishedNewGameClass : `${quietButtonClass} flex-1`}
          onClick={newGame}
        >
          New game
        </button>
      </div>
    </>
  );
}
