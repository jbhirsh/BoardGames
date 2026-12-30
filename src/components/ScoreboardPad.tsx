import { useEffect, useId, useRef, useState } from 'react';
import { cardKeyOf } from '../data/sheetPads';
import type { RuleLine } from '../data/scoreCalculators';
import { useJustWon } from '../hooks/useWin';
import { boardStanding, boardTarget, isBlankBoard, readBoardSave, wentOutScores } from '../utils/generatedPads';
import { useConfirm } from './ConfirmSheet';
import { useRoundEditing } from '../hooks/useRoundEditing';
import { useStorage } from '../hooks/useStorage';
import PlayersSetup from './PlayersSetup';
import { renameSeat } from '../utils/renameSeat';
import Notice from './Notice';
import { RoundActions, RoundForm, RoundsFooter, RoundsTable } from './RoundsParts';
import ScoringRules from './ScoringRules';
import { quietButtonClass } from './scorePadClasses';
import { present } from '../../shared/must.ts';
import BoardFields from './BoardFields';
import BoardStandings from './BoardStandings';
import {
  blankBoard,
  boardAside,
  boardComplete,
  boardDraftOf,
  boardIssue,
  boardRound,
  type Scoreboard,
} from './boardForm';

/** What the footer's undo says, or null when there is nothing to undo. */
function undoLabel({
  rounds,
  editing,
  ended,
  hearts,
  round,
}: {
  rounds: number;
  editing: boolean;
  ended: boolean;
  hearts: boolean;
  round: string;
}): string | null {
  if (rounds === 0 || editing) return null;
  if (ended) return 'Keep playing';
  return hearts ? 'Undo' : `Undo last ${round.toLowerCase()}`;
}

/**
 * A stored scoreboard card's calculator (data/gameCards.ts): every round's scores. Players type
 * scores, or name who won a round. With no end score or set rounds, End game ends it. New game
 * keeps players, asking first. localStorage keeps progress.
 */
export default function ScoreboardPad({
  slug,
  part,
  rules,
  seats,
  startCount = seats.min,
  ruleLines,
}: {
  slug: string;
  /** The game inside `slug` these are for, when it has cards of its own (#575). */
  part?: string;
  rules: Scoreboard;
  seats: { min: number; max: number };
  /** The players a new game starts with (usePadPlayers): the setup card's count, within the seats. */
  startCount?: number;
  ruleLines: (players: number) => readonly RuleLine[];
}) {
  const { ask, dialog } = useConfirm();
  const storage = useStorage();
  const key = `gameroom:score:card:${cardKeyOf(slug, part)}`;
  const round = rules.roundName ?? 'Round';
  const [initial] = useState(() => {
    try {
      const saved = readBoardSave(JSON.parse(storage.get(key) ?? 'null'), seats);
      if (saved) return saved;
    } catch {
      // Unreadable text: a fresh game.
    }
    const names = Array.from({ length: startCount }, (_, i) => `Player ${i + 1}`);
    return { names, rounds: [], started: false, ended: undefined };
  });
  const [names, setNames] = useState(initial.names);
  const [rounds, setRounds] = useState<number[][]>(initial.rounds);
  const [started, setStarted] = useState(initial.started);
  const [ended, setEnded] = useState(initial.ended === true);
  const [draft, setDraft] = useState(() => initial.draft ?? blankBoard(initial.names.length));
  const formId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  const players = names.length;
  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const scores = rules.wentOut ? rounds.map(wentOutScores) : rounds;
  const standing = boardStanding(rules, scores, players);
  const { totals, leaders } = standing;
  const over = standing.over || (ended && rounds.length > 0);
  // The picks this table is asked, and nothing for a game whose scores are typed.
  const picks = rules.picks?.filter((p) => players >= (p.from ?? 0));
  const roundName = (i: number) => `${round} ${i + 1}`;
  // Hearts-look cards keep tokens: each heart tap is its own round, undoable.
  const target = boardTarget(rules, players);
  // Hearts need a target for these players to draw, and no set rounds to end them early.
  const hearts = rules.tokens === 'heart' && target !== null && target <= 20 && rules.rounds === null;
  const {
    editing,
    said,
    typed: kept,
    cancel,
    remove,
    save: saveRound,
    edit,
    newGame,
    undoRound,
  } = useRoundEditing({
    ask,
    roundName,
    rounds,
    setRounds,
    // Back to the players' setup is a new game, which nobody has ended.
    setStarted: (on) => {
      setStarted(on);
      setEnded(false);
    },
    draft,
    setDraft,
    emptyDraft: () => blankBoard(players),
    isBlank: isBlankBoard,
    // Hearts draw no form, so Undo has nothing to put back into one.
    draftOf: (round: number[]) => (hearts ? blankBoard(players) : boardDraftOf(rules, round, picks)),
  });

  useEffect(() => {
    const form = isBlankBoard(kept) ? undefined : kept;
    storage.set(key, JSON.stringify({ names, rounds, started, draft: form, ...(ended && { ended }) }));
  }, [storage, key, names, rounds, started, kept, ended]);

  useEffect(() => {
    if (editing === null) return;
    (present(titleRef.current) as Partial<Element>).scrollIntoView?.({ block: 'start' });
    present(titleRef.current).focus({ preventScroll: true });
  }, [editing]);

  const celebrate = useJustWon(over && editing === null);
  const complete = boardComplete(rules, draft, picks);
  const issue = complete ? boardIssue(rules, draft) : null;
  const heartWinners = hearts ? totals.flatMap((t, i) => (t >= target ? [i] : [])) : leaders;
  const setHearts = (player: number, n: number) =>
    setRounds((prev) => [...prev, totals.map((t, i) => (i === player ? n - t : 0))]);
  const status =
    !over && rules.rounds !== null && rounds.length > 0 ? `${rounds.length} of ${rules.rounds} played.` : '';

  const addPlayer = () => {
    setNames((prev) => [...prev, `Player ${prev.length + 1}`]);
    setDraft(blankBoard(players + 1));
  };
  const removePlayer = (i: number) => {
    setNames((prev) => prev.filter((_, j) => j !== i));
    setDraft(blankBoard(players - 1));
  };

  // Only the Add button calls this, and it is disabled until the round is complete.
  const save = () => {
    // A round added after every one was deleted starts a game nobody has ended.
    if (editing === null) setEnded(false);
    saveRound(boardRound(rules, draft, picks, players));
  };
  // A game with no end score and no set rounds is over when the table says so.
  const openEnded = !hearts && target === null && rules.rounds === null;

  if (!started) {
    return (
      <>
        {dialog}
        <PlayersSetup
          names={names}
          onRename={(i, name) => setNames(renameSeat(i, name))}
          seats={seats}
          onAdd={addPlayer}
          onRemove={removePlayer}
          onStart={() => setStarted(true)}
          remember
          lines={ruleLines(players)}
          slug={slug}
          part={part}
        />
      </>
    );
  }

  const finished = over && editing === null;
  return (
    <>
      {dialog}
      <BoardStandings
        shown={shown}
        totals={totals}
        winners={heartWinners}
        leaders={leaders}
        tokens={hearts}
        target={target}
        over={over}
        finished={finished}
        celebrate={celebrate}
        status={status}
        onTokens={setHearts}
      />

      {!hearts && (!over || editing !== null) && (
        <RoundForm
          formId={formId}
          titleRef={titleRef}
          title={editing === null ? roundName(rounds.length) : `Fix ${roundName(editing).toLowerCase()}`}
          aside={boardAside(rules, draft)}
        >
          <BoardFields formId={formId} rules={rules} draft={draft} onDraft={setDraft} shown={shown} picks={picks} />
          {issue && <Notice tone="warning">{issue}</Notice>}
          <RoundActions
            editing={editing !== null}
            onDelete={remove}
            onCancel={cancel}
            onSave={save}
            addLabel={`Add ${roundName(rounds.length).toLowerCase()}`}
            incomplete={!complete}
          />
        </RoundForm>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>

      {!hearts && rounds.length > 0 && (
        <RoundsTable
          round={round}
          names={shown}
          rows={scores}
          totals={totals}
          editing={editing}
          roundName={roundName}
          onEdit={edit}
        />
      )}

      {openEnded && !over && editing === null && rounds.length > 0 && (
        <button type="button" className={`${quietButtonClass} mt-3 w-full`} onClick={() => setEnded(true)}>
          End game
        </button>
      )}
      {!finished && <ScoringRules slug={slug} part={part} lines={ruleLines(players)} />}
      <RoundsFooter
        undoLabel={undoLabel({ rounds: rounds.length, editing: editing !== null, ended, hearts, round })}
        onUndo={ended ? () => setEnded(false) : undoRound}
        finished={finished}
        onNewGame={newGame}
      />
    </>
  );
}
