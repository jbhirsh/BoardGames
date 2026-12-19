import { useEffect, useId, useRef, useState } from 'react';
import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { useJustWon } from '../hooks/useWin';
import { boardStanding, boardTarget, readBoardSave } from '../utils/generatedPads';
import { cleanInput, num, showScore } from '../utils/scoreInput';
import { useConfirm } from './ConfirmSheet';
import { useRoundEditing } from '../hooks/useRoundEditing';
import { useStorage } from '../hooks/useStorage';
import PlayersSetup from './PlayersSetup';
import { renameSeat } from '../utils/renameSeat';
import { RoundActions, RoundForm, RoundsFooter, RoundsTable } from './RoundsParts';
import ScoreCards from './ScoreCards';
import ScoreInput, { SignButton } from './ScoreInput';
import ScoringRules from './ScoringRules';
import TokenHearts from './TokenHearts';
import WinBanner from './WinBanner';
import { TEAM_TEXT } from './timerClasses';
import { inputWrapClass, playerLabelClass, rowClass } from './scorePadClasses';

type Scoreboard = Extract<CalculatorJson, { type: 'scoreboard' }>;

const toneOf = (i: number) => TEAM_TEXT[i % TEAM_TEXT.length];

/** The score a round brings: a bare number, or with a sign where the game allows below zero. */
const SCORE_MAX = 9999;

/**
 * The Score Calculator of a game whose stored card (data/gameCards.ts) is a
 * scoreboard: the same screens as the card games' round pad (RoundScorePad),
 * with nothing to set up. Everything the rulebook knows (the target, the
 * set rounds, who wins, the start, whether a round can score below zero) is
 * on the card; the target and who wins are said in Scoring Rules, and the
 * player only types names and scores.
 *   - Setup: the players' names, Start, and Scoring Rules.
 *   - Play: each player's total (the leader crowned once it is over), the
 *     round to enter, every round so far in a table (a round's number opens
 *     it to fix or delete) and Total.
 * New game keeps the players and clears the rounds, asking first. The game
 * in progress is kept in localStorage.
 */
export default function ScoreboardPad({
  slug,
  rules,
  seats,
  startCount = seats.min,
  ruleLines,
}: {
  slug: string;
  rules: Scoreboard;
  seats: { min: number; max: number };
  /** The players a new game starts with (usePadPlayers): the setup card's count, within the seats. */
  startCount?: number;
  ruleLines: readonly RuleLine[];
}) {
  const { ask, dialog } = useConfirm();
  const storage = useStorage();
  const key = `gameroom:score:card:${slug}`;
  const round = 'Round';
  const unit = 'pts';
  const [initial] = useState(() => {
    try {
      const saved = readBoardSave(JSON.parse(storage.get(key) ?? 'null'), seats);
      if (saved) return saved;
    } catch {
      // Unreadable text: a fresh game.
    }
    return { names: Array.from({ length: startCount }, (_, i) => `Player ${i + 1}`), rounds: [], started: false };
  });
  const [names, setNames] = useState(initial.names);
  const [rounds, setRounds] = useState<number[][]>(initial.rounds);
  const [started, setStarted] = useState(initial.started);
  const [draft, setDraft] = useState<string[]>(() => Array(initial.names.length).fill(''));
  const formId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    storage.set(key, JSON.stringify({ names, rounds, started }));
  }, [storage, key, names, rounds, started]);

  const players = names.length;
  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const { totals, over, leaders } = boardStanding(rules, rounds, players);
  const roundName = (i: number) => `${round} ${i + 1}`;
  const empty = () => Array<string>(players).fill('');
  const {
    editing,
    said,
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
    setStarted,
    setDraft,
    emptyDraft: empty,
    draftOf: (round) => round.map(String),
  });

  useEffect(() => {
    if (editing === null) return;
    titleRef.current!.scrollIntoView?.({ block: 'start' });
    titleRef.current!.focus({ preventScroll: true });
  }, [editing]);

  const celebrate = useJustWon(over && editing === null);
  const complete = draft.every((d) => d !== '');
  // A card with the hearts look keeps tokens, not rounds: a tap on a heart is a round of its own, which Undo takes back.
  const target = boardTarget(rules, players);
  // Hearts need a target for these players to draw, and no set rounds to end them early.
  const hearts = rules.tokens === 'heart' && target !== null && target <= 20 && rules.rounds === null;
  const heartWinners = hearts ? totals.flatMap((t, i) => (target !== null && t >= target ? [i] : [])) : leaders;
  const winners = heartWinners.map((i) => shown[i]);
  const setHearts = (player: number, n: number) =>
    setRounds((prev) => [...prev, totals.map((t, i) => (i === player ? n - t : 0))]);
  const status =
    !over && rules.rounds !== null && rounds.length > 0 ? `${rounds.length} of ${rules.rounds} played.` : '';

  const addPlayer = () => {
    setNames((prev) => [...prev, `Player ${prev.length + 1}`]);
    setDraft(Array<string>(players + 1).fill(''));
  };
  const removePlayer = (i: number) => {
    setNames((prev) => prev.filter((_, j) => j !== i));
    setDraft(Array<string>(players - 1).fill(''));
  };

  // Only the Add button calls this, and it is disabled until every box is filled in.
  const save = () => saveRound(draft.map(num));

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
          lines={ruleLines}
          slug={slug}
        />
      </>
    );
  }

  const finished = over && editing === null;
  return (
    <>
      {dialog}
      <section aria-label="Standings">
        {hearts ? (
          <TokenHearts
            names={shown}
            tokens={totals}
            target={target}
            winners={over ? heartWinners : []}
            onSet={setHearts}
          />
        ) : (
          <ScoreCards
            label="Standings"
            cards={shown.map((name, i) => ({
              name,
              score: showScore(totals[i]),
              leads: over && heartWinners.includes(i),
            }))}
          />
        )}
        {finished ? (
          <div className="mb-3">
            <WinBanner
              celebrate={celebrate}
              headline={`${winners.join(' and ')} ${winners.length > 1 ? 'tie for the win' : 'wins'}.`}
              detail={hearts ? `${totals[heartWinners[0]]} tokens` : `${showScore(totals[leaders[0]])} ${unit}`}
              result={shown.map((name, i) => ({ name, score: totals[i], won: heartWinners.includes(i) }))}
            />
          </div>
        ) : (
          status && (
            <p className="mb-3 text-[16px] text-text" role="status">
              {status}
            </p>
          )
        )}
      </section>

      {!hearts && (!over || editing !== null) && (
        <RoundForm
          formId={formId}
          titleRef={titleRef}
          title={editing === null ? roundName(rounds.length) : `Fix ${roundName(editing).toLowerCase()}`}
        >
          {shown.map((n, i) => (
            <div key={i} className={rowClass}>
              <label className={`${playerLabelClass} ${toneOf(i)}`} htmlFor={`${formId}-box-${i}`} data-lint-input>
                {n}
              </label>
              <div className={inputWrapClass}>
                {rules.negatives && (
                  <SignButton
                    label={`± Switch ${n}'s sign`}
                    value={num(draft[i])}
                    onFlip={() => setDraft((d) => d.map((b, j) => (j === i ? String(-num(b)) : b)))}
                  />
                )}
                <ScoreInput
                  id={`${formId}-box-${i}`}
                  unit={unit}
                  negative={rules.negatives}
                  value={draft[i]}
                  onChange={(e) =>
                    setDraft((d) =>
                      d.map((b, j) => (j === i ? cleanInput(e.target.value, rules.negatives === true, SCORE_MAX) : b)),
                    )
                  }
                />
              </div>
            </div>
          ))}
          <RoundActions
            editing={editing !== null}
            onDelete={remove}
            onCancel={cancel}
            onSave={save}
            addLabel={`Add ${roundName(rounds.length).toLowerCase()}`}
            // Add waits for every box, which needs no words here: the empty boxes are on screen.
            missing={!complete && ''}
            formId={formId}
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
          rows={rounds}
          totals={totals}
          editing={editing}
          roundName={roundName}
          onEdit={edit}
        />
      )}

      {!finished && <ScoringRules slug={slug} lines={ruleLines} />}
      <RoundsFooter
        undoLabel={
          rounds.length > 0 && editing === null ? (hearts ? 'Undo' : `Undo last ${round.toLowerCase()}`) : null
        }
        onUndo={undoRound}
        finished={finished}
        onNewGame={newGame}
      />
    </>
  );
}
