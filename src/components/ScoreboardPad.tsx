import { useEffect, useId, useRef, useState } from 'react';
import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { useJustWon } from '../hooks/useWin';
import {
  WENT_OUT,
  boardStanding,
  boardTarget,
  handIssue,
  moonScores,
  moonShooter,
  readBoardSave,
  wentOutScores,
} from '../utils/generatedPads';
import { cleanInput, num, showScore } from '../utils/scoreInput';
import { useConfirm } from './ConfirmSheet';
import { useRoundEditing } from '../hooks/useRoundEditing';
import { useStorage } from '../hooks/useStorage';
import PlayersSetup from './PlayersSetup';
import { renameSeat } from '../utils/renameSeat';
import Notice from './Notice';
import { Choice, RoundActions, RoundForm, RoundsFooter, RoundsTable } from './RoundsParts';
import ScoreCards from './ScoreCards';
import ScoreInput from './ScoreInput';
import ScoringRules from './ScoringRules';
import TokenHearts from './TokenHearts';
import WinBanner from './WinBanner';
import { TEAM_TEXT } from './timerClasses';
import { hintClass, panelClass, playerLabelClass, rowClass } from './scorePadClasses';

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
 * player only types names and scores. A card can also name its rounds
 * (`roundName`), ask who went out, that player scoring what the others are
 * left holding (`wentOut`, saved as WENT_OUT in their place), and hold a set
 * number of points a hand, one player perhaps taking them all (`handTotal`).
 *   - Setup: the players' names, Start, and Scoring Rules.
 *   - Play: each player's total (the leader crowned once it is over), the
 *     round to enter, every round so far in a table (a round's number opens
 *     it to fix or delete) and Total.
 * New game keeps the players and clears the rounds, asking first. The game
 * in progress is kept in localStorage.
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
  const key = `gameroom:score:card:${part ? `${slug}.${part}` : slug}`;
  const round = rules.roundName ?? 'Round';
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
  const blank = (count: number) => ({ boxes: Array<string>(count).fill(''), out: null as number | null, moon: -1 });
  const [draft, setDraft] = useState(() => blank(initial.names.length));
  const formId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    storage.set(key, JSON.stringify({ names, rounds, started }));
  }, [storage, key, names, rounds, started]);

  const players = names.length;
  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const scores = rules.wentOut ? rounds.map(wentOutScores) : rounds;
  const { totals, over, leaders } = boardStanding(rules, scores, players);
  const roundName = (i: number) => `${round} ${i + 1}`;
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
    emptyDraft: () => blank(players),
    draftOf: (round: number[]) => {
      const shooter = rules.handTotal?.moon ? moonShooter(round, rules.handTotal.points) : null;
      return {
        boxes: round.map((n) => (shooter !== null || n === WENT_OUT ? '' : String(n))),
        out: rules.wentOut ? round.indexOf(WENT_OUT) : null,
        moon: shooter ?? -1,
      };
    },
  });

  useEffect(() => {
    if (editing === null) return;
    titleRef.current!.scrollIntoView?.({ block: 'start' });
    titleRef.current!.focus({ preventScroll: true });
  }, [editing]);

  const celebrate = useJustWon(over && editing === null);
  // Asked who went out, a hand left blank is worth nothing; a hand with a set total needs one box filled in.
  const shot = draft.moon >= 0;
  const complete = rules.wentOut
    ? draft.out !== null
    : rules.handTotal
      ? shot || draft.boxes.some((d) => d !== '')
      : draft.boxes.every((d) => d !== '');
  // Whoever went out has no box: what was typed there before they were picked is scored by nobody.
  const typed = draft.boxes.reduce((sum, d, i) => sum + (i === draft.out ? 0 : num(d)), 0);
  const aside = rules.wentOut
    ? typed === 0
      ? undefined
      : `+${typed} pts`
    : rules.handTotal && !shot && typed > 0 && typed < rules.handTotal.points
      ? `${rules.handTotal.points - typed} pts left`
      : undefined;
  const issue = rules.handTotal && !shot && complete ? handIssue(draft.boxes, rules.handTotal) : null;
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
    setDraft(blank(players + 1));
  };
  const removePlayer = (i: number) => {
    setNames((prev) => prev.filter((_, j) => j !== i));
    setDraft(blank(players - 1));
  };

  // Only the Add button calls this, and it is disabled until every box is filled in.
  const save = () =>
    saveRound(
      shot
        ? moonScores(players, draft.moon, rules.handTotal!.points)
        : draft.boxes.map((d, i) => (i === draft.out ? WENT_OUT : num(d))),
    );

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
      <section aria-label="Standings">
        {hearts ? (
          <div className={`${panelClass} mb-3`}>
            <TokenHearts names={shown} tokens={totals} target={target} winners={heartWinners} onSet={setHearts} />
          </div>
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
          aside={aside}
        >
          {rules.wentOut && (
            <Choice
              label="Who went out?"
              options={shown.map((n, i) => ({ value: i, name: n, tone: toneOf(i) }))}
              value={draft.out}
              onChange={(out) => setDraft((d) => ({ ...d, out }))}
            />
          )}
          {rules.handTotal?.moon && (
            <Choice
              label="Did anyone shoot the moon?"
              options={[{ value: -1, name: 'No' }, ...shown.map((n, i) => ({ value: i, name: n, tone: toneOf(i) }))]}
              value={draft.moon}
              onChange={(moon) => setDraft((d) => ({ ...d, moon }))}
            />
          )}
          {shot && (
            <p className={hintClass}>
              {shown[draft.moon]} scores 0 and everyone else {rules.handTotal!.points}.
            </p>
          )}
          {shown.map((n, i) =>
            shot || (rules.wentOut && (draft.out === null || draft.out === i)) ? null : (
              <div key={i} className={rowClass}>
                <label className={`${playerLabelClass} ${toneOf(i)}`} htmlFor={`${formId}-box-${i}`} data-lint-input>
                  {n}
                </label>
                <ScoreInput
                  id={`${formId}-box-${i}`}
                  unit={unit}
                  negative={rules.negatives}
                  value={draft.boxes[i]!}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      boxes: d.boxes.map((b, j) =>
                        j === i ? cleanInput(e.target.value, rules.negatives === true, SCORE_MAX) : b,
                      ),
                    }))
                  }
                />
              </div>
            ),
          )}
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

      {!finished && <ScoringRules slug={slug} part={part} lines={ruleLines(players)} />}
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
