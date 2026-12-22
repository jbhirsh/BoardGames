import { useEffect, useId, useRef, useState } from 'react';
import type { RuleLine } from '../data/scoreCalculators';
import { useJustWon } from '../hooks/useWin';
import { useRoundEditing } from '../hooks/useRoundEditing';
import { useStorage } from '../hooks/useStorage';
import { readHandsSave, scoreHands, type Hands, type HandEntry } from '../utils/handScore';
import { cleanInput, num, showScore } from '../utils/scoreInput';
import { useConfirm } from './ConfirmSheet';
import PlayersSetup from './PlayersSetup';
import { renameSeat } from '../utils/renameSeat';
import { RoundActions, RoundForm, RoundsFooter, RoundsTable } from './RoundsParts';
import ScoreCards from './ScoreCards';
import ScoreInput from './ScoreInput';
import ScoringRules from './ScoringRules';
import WinBanner from './WinBanner';
import {
  checkClass,
  checkboxClass,
  inputWrapClass,
  playerLabelClass,
  rowClass,
  segButtonClass,
} from './scorePadClasses';

/** What the form holds for a hand: the hand-wide inputs, and each seat's, as typed (a pick is "0" or "1", a tick "1"). */
interface Draft {
  hand: Record<string, string>;
  seats: Record<string, string>[];
}

const SCORE_MAX = 9999;
const round = 'Hand';

/**
 * The Score Calculator of a game whose stored card is `hands` (data/gameCards.ts), as Euchre and Spades
 * are: a hand at a time, the card's inputs (who chose trump, tricks taken, a bid for each seat) in a
 * form, and what the card's rules make of them (utils/handScore.ts) added to each side's total, with
 * the counters it keeps (Spades' bags) carried from hand to hand. The same screens as the other round
 * pads: Start (the players' names, for a game with seats), the two sides' totals, the hand to enter,
 * every hand so far in a table (its number opens it to fix or delete), Undo and New game. The game in
 * progress is kept in localStorage.
 */
export default function HandsPad({
  slug,
  part,
  rules,
  ruleLines,
}: {
  slug: string;
  /** The game inside `slug` these are for, when it has cards of its own (#575). */
  part?: string;
  rules: Hands;
  ruleLines: (players: number | null) => readonly RuleLine[];
}) {
  const { ask, dialog } = useConfirm();
  const storage = useStorage();
  const key = `gameroom:score:card:${part ? `${slug}.${part}` : slug}`;
  const seatCount = Math.max(0, ...(rules.seats?.flat() ?? []));
  // A card with seats is played by four; named sides alone are of any size.
  const lines = ruleLines(rules.seats ? 4 : null);
  const [initial] = useState(() => {
    try {
      const saved = readHandsSave(JSON.parse(storage.get(key) ?? 'null'), seatCount);
      if (saved) return saved;
    } catch {
      // Unreadable text: a fresh game.
    }
    return { names: Array.from({ length: seatCount }, (_, i) => `Player ${i + 1}`), rounds: [], started: false };
  });
  const [names, setNames] = useState(initial.names);
  const [rounds, setRounds] = useState<HandEntry[]>(initial.rounds);
  const [started, setStarted] = useState(initial.started || seatCount === 0);
  const emptyDraft = (): Draft => ({ hand: {}, seats: Array.from({ length: seatCount }, () => ({})) });
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const formId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    storage.set(key, JSON.stringify({ names, rounds, started }));
  }, [storage, key, names, rounds, started]);

  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  // Each side as the table knows it: the players on it, or the card's own name for it.
  const sides = rules.seats
    ? rules.seats.map((seats) => seats.map((s) => shown[s - 1]).join(' and '))
    : [...rules.sides];
  const { rows, totals, carry } = scoreHands(rules, rounds);
  const target = rules.target;
  const over =
    rounds.length > 0 &&
    (rules.rounds !== null ? rounds.length >= rules.rounds : target !== null && totals.some((t) => t >= target));
  const best = rules.direction === 'low' ? Math.min(...totals) : Math.max(...totals);
  const leaders = totals.flatMap((t, i) => (t === best ? [i] : []));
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
  } = useRoundEditing<HandEntry, Draft>({
    ask,
    roundName,
    rounds,
    setRounds,
    setStarted: (s) => setStarted(s || seatCount === 0),
    setDraft,
    emptyDraft,
    draftOf: (r) => ({
      hand: Object.fromEntries(Object.entries(r.hand).map(([k, v]) => [k, String(v)])),
      seats: r.seats.map((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)]))),
    }),
  });

  useEffect(() => {
    if (editing === null) return;
    titleRef.current!.scrollIntoView?.({ block: 'start' });
    titleRef.current!.focus({ preventScroll: true });
  }, [editing]);

  const celebrate = useJustWon(over && editing === null);
  const finished = over && editing === null;

  // A pick or a number is waiting for an answer, one at the card's smallest or more; a tick is no until ticked.
  const filled = (input: Hands['inputs'][number], text: string | undefined) =>
    input.kind === 'tick' || ((text ?? '') !== '' && Number(text) >= input.min);
  const complete = rules.inputs.every((input) =>
    input.per === 'hand'
      ? filled(input, draft.hand[input.id])
      : draft.seats.every((seat) => filled(input, seat[input.id])),
  );
  const toEntry = (): HandEntry => ({
    hand: Object.fromEntries(
      rules.inputs.filter((i) => i.per === 'hand').map((i) => [i.id, num(draft.hand[i.id] ?? '')]),
    ),
    seats: draft.seats.map((seat) =>
      Object.fromEntries(rules.inputs.filter((i) => i.per === 'seat').map((i) => [i.id, num(seat[i.id] ?? '')])),
    ),
  });
  const setHand = (id: string, text: string) => setDraft((d) => ({ ...d, hand: { ...d.hand, [id]: text } }));
  const setSeat = (seat: number, id: string, text: string) =>
    setDraft((d) => ({ ...d, seats: d.seats.map((s, i) => (i === seat ? { ...s, [id]: text } : s)) }));

  if (!started) {
    return (
      <>
        {dialog}
        <PlayersSetup
          names={names}
          onRename={(i, name) => setNames(renameSeat(i, name))}
          onStart={() => setStarted(true)}
          remember
          lines={lines}
          slug={slug}
          part={part}
        />
      </>
    );
  }

  const box = (
    id: string,
    text: string,
    onChange: (text: string) => void,
    input: Hands['inputs'][number],
    label?: string,
  ) =>
    input.kind === 'tick' ? (
      <label className={checkClass}>
        <input
          type="checkbox"
          className={checkboxClass}
          checked={text === '1'}
          onChange={(e) => onChange(e.target.checked ? '1' : '0')}
        />
        <span>{label ?? input.label}</span>
      </label>
    ) : input.kind === 'pick' ? (
      <div role="group" aria-label={input.label} className="flex flex-wrap gap-2">
        {sides.map((side, s) => (
          <button
            key={s}
            type="button"
            className={segButtonClass}
            aria-pressed={text === String(s)}
            onClick={() => onChange(String(s))}
          >
            {side}
          </button>
        ))}
      </div>
    ) : (
      <div className={inputWrapClass}>
        <ScoreInput
          id={id}
          value={text}
          onChange={(e) => onChange(cleanInput(e.target.value, false, Math.min(SCORE_MAX, input.max)))}
        />
      </div>
    );

  return (
    <>
      {dialog}
      <section aria-label="Standings">
        <ScoreCards
          label="Standings"
          cards={sides.map((name, i) => ({
            name,
            score: showScore(totals[i]),
            leads: over && leaders.includes(i),
            note:
              rules.counters.length > 0 ? (
                <span className="text-[12px] text-text3">
                  {rules.counters.map((c) => `${c.label} ${carry[c.id]?.[i] ?? 0}`).join(', ')}
                </span>
              ) : undefined,
          }))}
        />
        {finished && (
          <div className="mb-3">
            <WinBanner
              celebrate={celebrate}
              headline={`${leaders.map((i) => sides[i]).join(' and ')} ${leaders.length > 1 ? 'tie for the win' : 'wins'}.`}
              detail={`${showScore(totals[leaders[0]])} pts`}
              result={
                // Sides of seats are their players, each logged with the side's total.
                rules.seats
                  ? rules.seats.flatMap((seats, side) =>
                      seats.map((s) => ({ name: shown[s - 1], score: totals[side], won: leaders.includes(side) })),
                    )
                  : sides.map((name, i) => ({ name, score: totals[i], won: leaders.includes(i) }))
              }
            />
          </div>
        )}
      </section>

      {(!over || editing !== null) && (
        <RoundForm
          formId={formId}
          titleRef={titleRef}
          title={editing === null ? roundName(rounds.length) : `Fix ${roundName(editing).toLowerCase()}`}
        >
          {rules.inputs
            .filter((i) => i.per === 'hand')
            .map((input) => (
              <div key={input.id} className={rowClass}>
                {input.kind !== 'tick' && (
                  <label className={playerLabelClass} htmlFor={`${formId}-${input.id}`}>
                    {input.label}
                  </label>
                )}
                {box(`${formId}-${input.id}`, draft.hand[input.id] ?? '', (t) => setHand(input.id, t), input)}
              </div>
            ))}
          {rules.inputs
            .filter((i) => i.per === 'seat')
            .flatMap((input) =>
              shown.map((n, seat) => (
                <div key={`${input.id}-${seat}`} className={rowClass}>
                  {input.kind !== 'tick' && (
                    <label className={playerLabelClass} htmlFor={`${formId}-${input.id}-${seat}`}>
                      <span data-lint-input>{n}</span>: {input.label.toLowerCase()}
                    </label>
                  )}
                  {box(
                    `${formId}-${input.id}-${seat}`,
                    draft.seats[seat]?.[input.id] ?? '',
                    (t) => setSeat(seat, input.id, t),
                    input,
                    `${n}: ${input.label.toLowerCase()}`,
                  )}
                </div>
              )),
            )}
          <RoundActions
            editing={editing !== null}
            onDelete={remove}
            onCancel={cancel}
            onSave={() => saveRound(toEntry())}
            addLabel={`Add ${roundName(rounds.length).toLowerCase()}`}
            incomplete={!complete}
          />
        </RoundForm>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>

      {rounds.length > 0 && (
        <RoundsTable
          round={round}
          names={sides}
          rows={rows}
          totals={totals}
          editing={editing}
          roundName={roundName}
          onEdit={edit}
        />
      )}

      {!finished && <ScoringRules slug={slug} part={part} lines={lines} />}
      <RoundsFooter
        undoLabel={rounds.length > 0 && editing === null ? `Undo last ${round.toLowerCase()}` : null}
        onUndo={undoRound}
        finished={finished}
        onNewGame={newGame}
      />
    </>
  );
}
