import { useEffect, useId, useRef, useState } from 'react';
import { safeStorage } from '../client/safeStorage';
import { unlockSound } from '../client/tableSound';
import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { useJustWon } from '../hooks/useWin';
import { boardStanding, readBoardSave } from '../utils/generatedPads';
import { cleanInput, num, showScore } from '../utils/scoreInput';
import { useConfirm } from './ConfirmSheet';
import { useRoundEditing } from '../hooks/useRoundEditing';
import PlayersSetup from './PlayersSetup';
import { RoundActions, RoundForm, RoundsFooter, RoundsTable } from './RoundsParts';
import ScoreCards from './ScoreCards';
import ScoreInput, { SignButton } from './ScoreInput';
import ScoringRules from './ScoringRules';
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
  ruleLines,
}: {
  slug: string;
  rules: Scoreboard;
  seats: { min: number; max: number };
  ruleLines: readonly RuleLine[];
}) {
  const { ask, dialog } = useConfirm();
  const key = `gameroom:score:card:${slug}`;
  const round = 'Round';
  const unit = 'pts';
  const [initial] = useState(() => {
    try {
      const saved = readBoardSave(JSON.parse(safeStorage.get(key) ?? 'null'), seats);
      if (saved) return saved;
    } catch {
      // Unreadable text: a fresh game.
    }
    return { names: Array.from({ length: seats.min }, (_, i) => `Player ${i + 1}`), rounds: [], started: false };
  });
  const [names, setNames] = useState(initial.names);
  const [rounds, setRounds] = useState<number[][]>(initial.rounds);
  const [started, setStarted] = useState(initial.started);
  const [draft, setDraft] = useState<string[]>(() => Array(initial.names.length).fill(''));
  const formId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    safeStorage.set(key, JSON.stringify({ names, rounds, started }));
  }, [key, names, rounds, started]);

  const players = names.length;
  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const { totals, over, leaders } = boardStanding(rules, rounds, players);
  const roundName = (i: number) => `${round} ${i + 1}`;
  const empty = () => Array<string>(players).fill('');
  const { editing, setEditing, said, setSaid, cancel, remove } = useRoundEditing({
    ask,
    roundName,
    setRounds,
    clearDraft: () => setDraft(empty()),
  });

  useEffect(() => {
    if (editing === null) return;
    titleRef.current!.scrollIntoView?.({ block: 'start' });
    titleRef.current!.focus({ preventScroll: true });
  }, [editing]);

  const celebrate = useJustWon(over && editing === null);
  const complete = draft.every((d) => d !== '');
  const winners = leaders.map((i) => shown[i]);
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

  function save() {
    if (!complete) return;
    unlockSound();
    const made = draft.map(num);
    const at = editing ?? rounds.length;
    setRounds((prev) => (editing === null ? [...prev, made] : prev.map((r, i) => (i === editing ? made : r))));
    setDraft(empty());
    setEditing(null);
    setSaid(`${roundName(at)} ${editing === null ? 'added' : 'saved'}.`);
  }

  function edit(i: number) {
    setEditing(i);
    setDraft(rounds[i].map(String));
    setSaid(`Editing ${roundName(i).toLowerCase()}.`);
  }

  function newGame() {
    const start = () => {
      setRounds([]);
      setEditing(null);
      setDraft(empty());
      setStarted(false);
      setSaid('');
    };
    if (rounds.length === 0) start();
    else
      ask({
        title: 'Start a new game?',
        body: 'Every round is cleared. The players stay.',
        yes: 'Start over',
        run: start,
      });
  }

  function undoRound() {
    setDraft(rounds[rounds.length - 1].map(String));
    setRounds((prev) => prev.slice(0, -1));
    setSaid(`${roundName(rounds.length - 1)} taken back.`);
  }

  if (!started) {
    return (
      <>
        {dialog}
        <PlayersSetup
          names={names}
          setNames={setNames}
          seats={seats}
          onAdd={addPlayer}
          onRemove={removePlayer}
          onStart={() => setStarted(true)}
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
        <ScoreCards
          label="Standings"
          cards={shown.map((name, i) => ({
            name,
            score: showScore(totals[i]),
            leads: over && leaders.includes(i),
          }))}
        />
        {finished ? (
          <div className="mb-3">
            <WinBanner
              celebrate={celebrate}
              headline={`${winners.join(' and ')} ${winners.length > 1 ? 'tie for the win' : 'wins'}.`}
              detail={`${showScore(totals[leaders[0]])} ${unit}`}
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

      {(!over || editing !== null) && (
        <RoundForm
          formId={formId}
          titleRef={titleRef}
          title={editing === null ? roundName(rounds.length) : `Fix ${roundName(editing).toLowerCase()}`}
        >
          {shown.map((n, i) => (
            <div key={i} className={rowClass}>
              <label className={`${playerLabelClass} ${toneOf(i)}`} htmlFor={`${formId}-box-${i}`}>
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
            missing={!complete && "Enter every player's score, 0 included."}
            formId={formId}
          />
        </RoundForm>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>

      {rounds.length > 0 && (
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

      {!finished && ruleLines.length > 0 && <ScoringRules slug={slug} lines={ruleLines} />}
      <RoundsFooter
        undoLabel={rounds.length > 0 && editing === null ? `Undo last ${round.toLowerCase()}` : null}
        onUndo={undoRound}
        finished={finished}
        onNewGame={newGame}
      />
    </>
  );
}
