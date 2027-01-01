import { useEffect, useState } from 'react';
import { useConfirm } from './ConfirmSheet';
import { playEnd, unlockSound } from '../client/tableSound';
import type { SafeStorage } from '../client/safeStorage';
import type { TeamGameRules } from '../data/scoreCalculators';
import { useHelperTimer } from '../context/helperTimerValue';
import { useGames } from '../context/useGames';
import { tableFactsOf, timerNameOf } from '../data/gameCards';
import { useStorage } from '../hooks/useStorage';
import { useTableTimer } from '../hooks/useTableTimer';
import {
  MAX_COUNT,
  emptyTurn,
  freshSave,
  readTeamSave,
  sideNames,
  teamStanding,
  turnPoints,
  type TeamSave,
} from '../utils/teamPad';
import ScoringRules from './ScoringRules';
import { useJustWon } from '../hooks/useWin';
import { useNewPlay } from '../hooks/useSaveToLog';
import ScoreCards from './ScoreCards';
import { finishedNewGameClass, quietButtonClass, winFootClass } from './scorePadClasses';
import { must } from '../../shared/must.ts';
import { TeamResult, TeamSetup, TurnPanel, TurnTimer } from './TeamPadParts';

const noSound = () => {};
function load(storage: SafeStorage, game: string, rules: TeamGameRules): TeamSave | null {
  try {
    return readTeamSave(rules, JSON.parse(storage.get(`gameroom:score:${game}`) ?? 'null'));
  } catch {
    return null;
  }
}

/** The setup's own fields as last edited, or a fresh one. */
function loadSetup(storage: SafeStorage, key: string, rules: TeamGameRules): TeamSave {
  try {
    return readTeamSave(rules, JSON.parse(storage.get(key) ?? 'null')) ?? freshSave(rules);
  } catch {
    return freshSave(rules);
  }
}

/**
 * The turn's countdown: the table's own, the Rule Helper's or the timer page's (#912), so both
 * show one. A preview, or a game with no turn length on its setup card, keeps a timer of its own.
 */
function useTurnTimer({
  game,
  part,
  saveAs,
  seconds,
  preview,
}: {
  game: string;
  part: string | undefined;
  saveAs: string;
  seconds: number;
  preview: boolean;
}) {
  const helper = useHelperTimer();
  const { cards } = useGames();
  const shared = preview ? undefined : timerNameOf(cards, game, part);
  const turn = shared === undefined ? undefined : tableFactsOf(cards, game, part).turnSeconds;
  // The helper keeps its own, with its sound, so this one stays idle and unsaved under it.
  let key: string | null = shared === undefined ? `gameroom:timer:${saveAs}` : `timer:${shared}`;
  if (helper) key = null;
  const own = useTableTimer(key, turn ?? seconds, preview || helper ? noSound : playEnd);
  return helper?.timer ?? own;
}

/** While a game is on, the Rule Helper's timer shows this pad's turn and names (#912). */
function useFollowedTurn(on: boolean, side: number, first: string, second: string) {
  const follow = useHelperTimer()?.follow;
  useEffect(() => {
    if (!follow || !on) return;
    follow({ team: side + 1, names: [first, second] });
    return () => follow(null);
  }, [follow, on, side, first, second]);
}

/**
 * The stored `teams` calculator (Taboo, utils/teamPad.ts). Equal turns end it; ties add a turn
 * each. Late points are allowed. Saved in StorageContext's storage. `preview` is silent, without
 * Scoring Rules.
 */
export default function TeamPad({
  game,
  rules,
  part,
  saveAs = game,
  preview = false,
}: {
  game: string;
  /** The stored card's (data/gameCards.ts, teamRulesOf). */
  rules: TeamGameRules;
  /** The game inside `game` these are for, when it has cards of its own (#575). */
  part?: string;
  /** Where the game in progress is kept, when not under `game`. */
  saveAs?: string;
  preview?: boolean;
}) {
  const { ask, dialog } = useConfirm();
  const newPlay = useNewPlay();
  const storage = useStorage();
  const [save, setSave] = useState<TeamSave | null>(() => load(storage, saveAs, rules));
  // The setup's own fields, until Start, kept so the full page shows the names typed in the helper (#912).
  const setupKey = `gameroom:score:setup:${saveAs}`;
  const [draftSetup, setDraftSetup] = useState(() => loadSetup(storage, setupKey, rules));
  // Written only as it is edited, so opening a pad saves nothing.
  const keepSetup = (next: TeamSave) => {
    setDraftSetup(next);
    storage.set(setupKey, JSON.stringify(next));
  };
  const timer = useTurnTimer({ game, part, saveAs, seconds: rules.seconds, preview });

  useEffect(() => {
    if (save) storage.set(`gameroom:score:${saveAs}`, JSON.stringify(save));
    else storage.remove(`gameroom:score:${saveAs}`);
  }, [storage, saveAs, save]);

  const two = (save ?? draftSetup).two;
  const view = save ?? draftSetup;
  const standing = teamStanding(rules, two, view.turns, view.log, view.ends?.length);
  const celebrate = useJustWon(standing.over);
  const base = two ? 'Player' : 'Team';
  const shown = sideNames(view);
  useFollowedTurn(!preview && save !== null && !standing.over, standing.turn, ...shown);

  if (!save) {
    return (
      <TeamSetup
        rules={rules}
        setup={draftSetup}
        patch={(next) => {
          const setup = { ...draftSetup, ...next };
          // Two players count points differently from teams, so the turn's counts start again.
          keepSetup(next.two === undefined ? setup : { ...setup, draft: emptyTurn(rules, setup.two) });
        }}
        onStart={() => setSave({ ...draftSetup, draft: emptyTurn(rules, draftSetup.two) })}
        base={base}
        preview={preview}
        game={game}
        part={part}
      />
    );
  }

  const { own, other } = turnPoints(rules, save.two, save.draft);
  const side = standing.turn;
  const running = timer.timer.status === 'running';
  const lastTurn = save.two && save.log.length === 2 * save.turns - 1;
  const bump = (i: number, by: 1 | -1) =>
    setSave({ ...save, draft: save.draft.map((n, j) => (j === i ? Math.min(MAX_COUNT, Math.max(0, n + by)) : n)) });

  /** `roundDone`: the deck ran out on this turn, which ends the round of a game played in them. */
  const endTurn = (roundDone = false) => {
    if (!preview) unlockSound();
    timer.reset();
    const log = [...save.log, save.draft];
    const ends = roundDone ? [...(save.ends ?? []), log.length] : save.ends;
    setSave({ ...save, log, ends, draft: emptyTurn(rules, save.two) });
  };

  /** Takes the last turn back: its counts return to the steppers to change and end again. */
  const undoTurn = () => {
    timer.reset();
    const log = save.log.slice(0, -1);
    const ends = save.ends?.filter((n) => n <= log.length);
    setSave({ ...save, log, ends, draft: must(save.log[save.log.length - 1]) });
  };

  const newGame = () => {
    const start = () => {
      newPlay();
      timer.reset();
      keepSetup({ ...save, log: [], ends: undefined, draft: emptyTurn(rules, save.two) });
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

  const lines = save.two && rules.twoPlayer ? rules.twoPlayer.rules : rules.rules;

  return (
    <>
      {dialog}
      <ScoreCards
        label="Teams"
        cards={[0, 1].map((i) => ({
          name: must(shown[i]),
          score: must(standing.scores[i]),
          active: !standing.over && side === i,
          leads: standing.winner === i,
        }))}
      />

      {standing.over ? (
        <TeamResult
          rules={rules}
          two={save.two}
          shown={shown}
          standing={standing}
          preview={preview}
          celebrate={celebrate}
        />
      ) : (
        <TurnPanel
          rules={rules}
          save={save}
          standing={standing}
          shown={shown}
          game={game}
          points={{ own, other }}
          timer={<TurnTimer timer={timer} running={running} preview={preview} />}
          lastTurn={lastTurn}
          onBump={bump}
          onEnd={() => endTurn()}
          onRoundDone={rules.phases && (() => endTurn(true))}
        />
      )}

      {!standing.over && !preview && <ScoringRules lines={lines} slug={game} part={part} />}
      <div
        className={`flex gap-3 max-sm:pb-[env(safe-area-inset-bottom,0px)] ${standing.over ? winFootClass : 'mt-3'}`}
      >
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
