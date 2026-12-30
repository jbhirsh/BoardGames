import { useEffect, useId, useRef, useState } from 'react';
import type { CalculatorJson } from '../data/gameCards';
import { cardKeyOf, type RoundPick } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { useJustWon } from '../hooks/useWin';
import {
  WENT_OUT,
  boardStanding,
  boardTarget,
  handIssue,
  isBlankBoard,
  moonScores,
  moonShooter,
  namedIn,
  pickScores,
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
import { hintClass, panelClass, playerLabelClass, quietButtonClass, rowClass, winGrowClass } from './scorePadClasses';
import { must, present } from '../../shared/must.ts';

/** A scoreboard card, with what its game asks of a round beyond it (data/pads.ts, specFromScoreboard). */
type Scoreboard = Extract<CalculatorJson, { type: 'scoreboard' }> & { picks?: readonly RoundPick[] };

const toneOf = (i: number) => TEAM_TEXT[i % TEAM_TEXT.length];

/** The score a round brings: a bare number, or with a sign where the game allows below zero. */
const SCORE_MAX = 9999;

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
  const unit = 'pts';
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
  const blank = (count: number) => ({
    boxes: Array<string>(count).fill(''),
    out: null as number | null,
    moon: -1,
    named: [] as (number | null)[],
  });
  const [draft, setDraft] = useState(() => initial.draft ?? blank(initial.names.length));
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
    emptyDraft: () => blank(players),
    isBlank: isBlankBoard,
    draftOf: (round: number[]) => {
      // Hearts draw no form, so Undo has nothing to put back into one.
      if (hearts) return blank(players);
      const shooter = rules.handTotal?.moon ? moonShooter(round, rules.handTotal.points) : null;
      return {
        boxes: round.map((n) => (shooter !== null || n === WENT_OUT ? '' : String(n))),
        out: rules.wentOut && round.includes(WENT_OUT) ? round.indexOf(WENT_OUT) : null,
        moon: shooter ?? -1,
        named: picks ? namedIn(picks, round) : [],
      };
    },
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
  // With who-went-out, a blank hand counts zero; a set-total hand needs one box filled.
  const shot = draft.moon >= 0;
  const complete = picks
    ? picks.every((_, k) => (draft.named[k] ?? null) !== null)
    : rules.wentOut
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
  const heartWinners = hearts ? totals.flatMap((t, i) => (t >= target ? [i] : [])) : leaders;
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

  const made = () => {
    if (picks) return pickScores(picks, draft.named, players);
    if (shot) return moonScores(players, draft.moon, must(rules.handTotal).points);
    return draft.boxes.map((d, i) => (i === draft.out ? WENT_OUT : num(d)));
  };
  // Only the Add button calls this, and it is disabled until the round is complete.
  const save = () => {
    // A round added after every one was deleted starts a game nobody has ended.
    if (editing === null) setEnded(false);
    saveRound(made());
  };
  // A game with no end score and no set rounds is over when the table says so.
  const openEnded = !hearts && target === null && rules.rounds === null;

  /** Naming a player takes them out of the later picks, which are asked again. */
  const name = (k: number, player: number) =>
    setDraft((d) => ({
      ...d,
      named: must(picks).map((_, j) => (j === k ? player : d.named[j] === player ? null : (d.named[j] ?? null))),
    }));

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
      <section aria-label="Standings" className={finished ? winGrowClass : undefined}>
        {hearts ? (
          <div className={`${panelClass} mb-3`}>
            <TokenHearts names={shown} tokens={totals} target={target} onSet={setHearts} />
          </div>
        ) : (
          <ScoreCards
            label="Standings"
            cards={shown.map((name, i) => ({
              name,
              score: showScore(must(totals[i])),
              leads: over && heartWinners.includes(i),
            }))}
          />
        )}
        {finished ? (
          <div className={`mb-3 max-sm:mt-9 max-sm:mb-6 ${winGrowClass}`} data-win>
            <WinBanner
              celebrate={celebrate}
              headline={`${winners.join(' and ')} ${winners.length > 1 ? 'tie for the win' : 'wins'}.`}
              detail={
                hearts
                  ? `${totals[must(heartWinners[0])]} tokens`
                  : `${showScore(must(totals[must(leaders[0])]))} ${unit}`
              }
              result={shown.map((name, i) => ({ name, score: must(totals[i]), won: heartWinners.includes(i) }))}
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
          {picks?.map((pick, k) => {
            const earlier = draft.named.slice(0, k);
            // A later pick shows once the ones before it are made.
            if (earlier.filter((n) => n !== null).length < k) return null;
            return (
              <Choice
                key={pick.id}
                label={pick.label}
                options={shown.flatMap((n, i) => (earlier.includes(i) ? [] : [{ value: i, name: n, tone: toneOf(i) }]))}
                value={draft.named[k] ?? null}
                onChange={(player) => name(k, player)}
              />
            );
          })}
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
              {shown[draft.moon]} scores 0 and everyone else {must(rules.handTotal).points}.
            </p>
          )}
          {shown.map((n, i) =>
            picks || shot || (rules.wentOut && (draft.out === null || draft.out === i)) ? null : (
              <div key={i} className={rowClass}>
                <label className={`${playerLabelClass} ${toneOf(i)}`} htmlFor={`${formId}-box-${i}`} data-lint-input>
                  {n}
                </label>
                <ScoreInput
                  id={`${formId}-box-${i}`}
                  unit={unit}
                  negative={rules.negatives}
                  value={must(draft.boxes[i])}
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

      {openEnded && !over && editing === null && rounds.length > 0 && (
        <button type="button" className={`${quietButtonClass} mt-3 w-full`} onClick={() => setEnded(true)}>
          End game
        </button>
      )}
      {!finished && <ScoringRules slug={slug} part={part} lines={ruleLines(players)} />}
      <RoundsFooter
        undoLabel={
          rounds.length === 0 || editing !== null
            ? null
            : ended
              ? 'Keep playing'
              : hearts
                ? 'Undo'
                : `Undo last ${round.toLowerCase()}`
        }
        onUndo={ended ? () => setEnded(false) : undoRound}
        finished={finished}
        onNewGame={newGame}
      />
    </>
  );
}
