import { useEffect, useState } from 'react';
import { useConfirm } from './ConfirmSheet';
import { playEnd, unlockSound } from '../client/tableSound';
import type { SafeStorage } from '../client/safeStorage';
import { TEAM_GAMES, type TeamGameId, type TeamGameRules } from '../data/scoreCalculators';
import { useStorage } from '../hooks/useStorage';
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
import ScoringRules from './ScoringRules';
import PlayersSetup from './PlayersSetup';
import Stepper from './Stepper';
import { PauseIcon, PlayIcon, ResetIcon } from './TimerIcons';
import WinBanner from './WinBanner';
import { useJustWon } from '../hooks/useWin';
import { useNewPlay } from '../hooks/useSaveToLog';
import { TEAM_TEXT } from './timerClasses';
import ScoreCards from './ScoreCards';
import { finishedNewGameClass, panelClass, quietButtonClass, wideNextClass } from './scorePadClasses';

/** Seconds left at which the timer pill turns amber and blinks. */
const WARN_SECONDS = 10;
const noSound = () => {};
const pillClass = 'relative flex h-8 w-29 items-stretch rounded-full text-[16px] font-semibold tabular-nums';
const pillPartClass =
  "relative flex cursor-pointer items-center justify-center after:absolute after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue";
function load(storage: SafeStorage, game: string, rules: TeamGameRules): TeamSave | null {
  try {
    return readTeamSave(rules, JSON.parse(storage.get(`gameroom:score:${game}`) ?? 'null'));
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
 * The game in progress is kept in localStorage (StorageContext's storage).
 * A `preview` (the review sheet's) plays without a sound, the table timer's
 * end included, and without Scoring Rules, which its sheet already shows.
 */
export default function TeamPad({
  game,
  stored,
  part,
  saveAs = game,
  preview = false,
}: {
  game: TeamGameId | string;
  stored?: TeamGameRules;
  /** The game inside `game` these are for, when it has cards of its own (#575). */
  part?: string;
  /** Where the game in progress is kept, when not under `game` (a pad that replaced one written in code). */
  saveAs?: string;
  preview?: boolean;
}) {
  const { ask, dialog } = useConfirm();
  const newPlay = useNewPlay();
  const storage = useStorage();
  // A game of the stored cards (data/gameCards.ts) brings its own rules; a code game's are TEAM_GAMES'.
  const rules = stored ?? TEAM_GAMES[game as TeamGameId];
  const [save, setSave] = useState<TeamSave | null>(() => load(storage, saveAs, rules));
  // The setup's own fields, until Start.
  const [draftSetup, setDraftSetup] = useState<TeamSave>(() => freshSave(rules));
  const timer = useTableTimer(`gameroom:timer:${saveAs}`, rules.seconds, preview ? noSound : playEnd);

  useEffect(() => {
    if (save) storage.set(`gameroom:score:${saveAs}`, JSON.stringify(save));
    else storage.remove(`gameroom:score:${saveAs}`);
  }, [storage, saveAs, save]);

  const two = (save ?? draftSetup).two;
  const view = save ?? draftSetup;
  const standing = teamStanding(rules, two, view.turns, view.log);
  const celebrate = useJustWon(standing.over);
  const base = two ? 'Player' : 'Team';
  const shown = [0, 1].map((i) => view.names[i].trim() || `${base} ${i + 1}`);

  if (!save) {
    const setup = draftSetup;
    const patch = (next: Partial<TeamSave>) => setDraftSetup((prev) => ({ ...prev, ...next }));
    const label = two && rules.twoPlayer ? rules.twoPlayer.turnsLabel : rules.turnsLabel;
    return (
      <>
        <PlayersSetup
          label={preview ? undefined : 'Setup'}
          names={setup.names}
          placeholder={(i) => `${base} ${i + 1}`}
          onRename={(i, name) => patch({ names: i ? [setup.names[0], name] : [name, setup.names[1]] })}
          onStart={() => setSave({ ...setup, draft: emptyTurn(rules, setup.two) })}
          remember={setup.two}
          lines={preview ? undefined : setup.two && rules.twoPlayer ? rules.twoPlayer.rules : rules.rules}
          slug={game}
          part={part}
          before={
            rules.twoPlayer && (
              <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="text-[16px] text-text" id="tp-two">
                  Two players
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={setup.two}
                  aria-labelledby="tp-two"
                  onClick={() => patch({ two: !setup.two })}
                  className={`relative h-6 w-10 flex-none cursor-pointer rounded-full after:absolute after:-inset-2.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${setup.two ? 'bg-blue-fill' : 'bg-bg3'}`}
                >
                  <span
                    className={`absolute top-0.5 size-5 rounded-full bg-on-fill [transition:left_0.15s] ${setup.two ? 'left-4.5' : 'left-0.5'}`}
                  />
                </button>
              </div>
            )
          }
          between={
            <div className="flex min-h-8 items-center justify-between gap-3">
              <span className="pb-px text-[16px] text-text">{label}</span>
              <Stepper
                value={String(setup.turns)}
                label="turns"
                onLess={setup.turns > 1 ? () => patch({ turns: setup.turns - 1 }) : undefined}
                onMore={setup.turns < MAX_TURNS ? () => patch({ turns: setup.turns + 1 }) : undefined}
              />
            </div>
          }
        />
      </>
    );
  }

  const kinds = kindsFor(rules, save.two);
  const { own, other } = turnPoints(rules, save.two, save.draft);
  const side = standing.turn;
  const noun = (n: number) => (n === 1 ? rules.unit.slice(0, -1) : rules.unit);
  const running = timer.timer.status === 'running';
  const idle = timer.timer.status === 'idle';
  const done = timer.timer.status === 'done';
  const left = secondsLeft(timer.timer, timer.now);
  // The last 10 seconds of a running turn: amber, blinking, before it goes red.
  const warning = running && left <= WARN_SECONDS;
  const time = clock(idle ? rules.seconds : left);
  const bump = (i: number, by: 1 | -1) =>
    setSave({ ...save, draft: save.draft.map((n, j) => (j === i ? Math.min(MAX_COUNT, Math.max(0, n + by)) : n)) });
  const lastTurn = save.two && save.log.length === 2 * save.turns - 1;

  const endTurn = () => {
    if (!preview) unlockSound();
    timer.reset();
    setSave({ ...save, log: [...save.log, save.draft], draft: emptyTurn(rules, save.two) });
  };

  /** Takes the last turn back: its counts return to the steppers to change and end again. */
  const undoTurn = () => {
    timer.reset();
    setSave({ ...save, log: save.log.slice(0, -1), draft: save.log[save.log.length - 1] });
  };

  const newGame = () => {
    const start = () => {
      newPlay();
      timer.reset();
      setDraftSetup({ ...save, log: [], draft: emptyTurn(rules, save.two) });
      setSave(null);
    };
    if (save.log.length === 0) start();
    else
      ask({
        title: 'Start a new game?',
        body: 'Every score is cleared. The players stay.',
        yes: 'Start over',
        run: start,
      });
  };

  const margin = Math.abs(standing.scores[0] - standing.scores[1]);
  const winLine = `${shown[standing.winner]} won by ${margin} ${noun(margin)}.`;
  // The rulebook's ratings name the team; the two-player way names the player instead.
  const band = rules.bands ? bandFor(rules.bands, standing.total) : '';
  const rating = save.two ? band.replace(/^(?:This )?Team /, `${shown[0]} `) : band;
  const lines = save.two && rules.twoPlayer ? rules.twoPlayer.rules : rules.rules;

  return (
    <>
      {dialog}
      <ScoreCards
        label="Teams"
        cards={[0, 1].map((i) => ({
          name: shown[i],
          score: standing.scores[i],
          active: !standing.over && side === i,
          crown: standing.over && !save.two && standing.winner === i,
        }))}
      />

      {standing.over ? (
        <section aria-label="Result">
          <WinBanner
            celebrate={celebrate}
            headline={save.two ? rating : winLine}
            detail={save.two || !rules.bands ? undefined : rating}
            // Two players play as one team, and share its rating: both are its winners.
            result={[0, 1].map((i) => ({
              name: shown[i],
              score: standing.scores[i],
              won: save.two || standing.winner === i,
            }))}
          />
        </section>
      ) : (
        <section className={`${panelClass} flex flex-col gap-3`} aria-label="Turn">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className={`text-[16px] font-semibold ${TEAM_TEXT[side]}`}>
                <span className="min-w-0 wrap-anywhere" data-lint-input>
                  {shown[side]}
                </span>
              </h2>
              <p className="text-[12px] text-text3">
                {standing.round > view.turns ? 'Tie-break round' : `Round ${standing.round} of ${standing.rounds}`}
              </p>
            </div>
            <span
              role="group"
              aria-label="Timer"
              className={`${pillClass} ${done ? 'bg-bad-tint/12 text-error-fg' : warning ? 'animate-time-warn bg-warn-bg text-warn-fg' : 'bg-blue-bg text-blue'}`}
            >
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
                <span className="sr-only">
                  {running ? 'Pause' : done ? 'Reset the timer' : idle ? 'Start the timer' : 'Resume the timer'},
                </span>{' '}
                <span>{time}</span>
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

      {!standing.over && !preview && <ScoringRules lines={lines} slug={game} part={part} />}
      <div className="mt-3 flex gap-3 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        {save.log.length > 0 && (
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
