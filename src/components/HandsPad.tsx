import { useEffect, useId, useRef, useState } from 'react';
import type { RuleLine } from '../data/scoreCalculators';
import { useJustWon } from '../hooks/useWin';
import { useRoundEditing } from '../hooks/useRoundEditing';
import { useStorage } from '../hooks/useStorage';
import {
  isBlankHands,
  readHandsSave,
  scoreHands,
  type Hands,
  type HandEntry,
  type HandsDraft as Draft,
} from '../utils/handScore';
import { cleanInput, num, showScore } from '../utils/scoreInput';
import { useConfirm } from './ConfirmSheet';
import { TEAM_TEXT } from './timerClasses';
import PlayersSetup from './PlayersSetup';
import { renameSeat } from '../utils/renameSeat';
import Notice from './Notice';
import { Choice, RoundActions, RoundForm, RoundsFooter, RoundsTable } from './RoundsParts';
import ScoreCards from './ScoreCards';
import ScoreInput from './ScoreInput';
import ScoringRules from './ScoringRules';
import TickBox from './TickBox';
import WinBanner from './WinBanner';
import { checkClass, inputWrapClass, playerLabelClass, rowClass, sheetSubClass, winGrowClass } from './scorePadClasses';
import { must, present } from '../../shared/must.ts';

const SCORE_MAX = 9999;
const round = 'Hand';
/** A seat's row where each seat enters several numbers: the player, then a box under each column's head. */
const colHeadClass = 'text-center text-[12px] font-semibold text-text2';
// A seat's name in the table labels the number boxes beside it, so it takes their 16px.
const seatNameClass = 'flex items-center gap-2 text-[16px] font-medium text-text';
const toneOf = (i: number) => TEAM_TEXT[i % TEAM_TEXT.length];
/** A counter as said: "2 bags", "1 bag". */
const countOf = (n: number, label: string) =>
  `${n} ${n === 1 ? label.toLowerCase().replace(/s$/, '') : label.toLowerCase()}`;

/**
 * The `hands` calculator (gameCards.ts; Euchre, Spades): one hand's inputs, scored by rules (handScore.ts), with
 * carried counters. Screens match other round pads: Start, totals, hand entry, history, Undo, New game. Saved in
 * localStorage.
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
  // A game with seats names its players; one without names its two sides, as partnerships.
  const defaultName = (i: number) => (seatCount ? `Player ${i + 1}` : must(rules.sides[i]));
  const defaults = Array.from({ length: seatCount || rules.sides.length });
  const [initial] = useState(() => {
    try {
      const saved = readHandsSave(JSON.parse(storage.get(key) ?? 'null'), seatCount);
      if (saved) return saved;
    } catch {
      // Unreadable text: a fresh game.
    }
    return { names: defaults.map((_, i) => defaultName(i)), rounds: [], started: false };
  });
  const [names, setNames] = useState(initial.names);
  const [rounds, setRounds] = useState<HandEntry[]>(initial.rounds);
  const [started, setStarted] = useState(initial.started);
  const emptyDraft = (): Draft => ({ hand: {}, seats: Array.from({ length: seatCount }, () => ({})) });
  const [draft, setDraft] = useState<Draft>(() => initial.draft ?? emptyDraft());
  const formId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  const shown = names.map((n, i) => n.trim() || defaultName(i));
  // Each side as the table knows it: the players on it, or the card's own name for it.
  const sides = rules.seats ? rules.seats.map((seats) => seats.map((s) => shown[s - 1]).join(' & ')) : shown;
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
    typed: kept,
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
    setStarted,
    draft,
    setDraft,
    emptyDraft,
    isBlank: isBlankHands,
    draftOf: (r) => ({
      hand: Object.fromEntries(Object.entries(r.hand).map(([k, v]) => [k, String(v)])),
      seats: r.seats.map((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)]))),
    }),
  });

  useEffect(() => {
    const form = isBlankHands(kept) ? undefined : kept;
    storage.set(key, JSON.stringify({ names, rounds, started, draft: form }));
  }, [storage, key, names, rounds, started, kept]);

  useEffect(() => {
    if (editing === null) return;
    (present(titleRef.current) as Partial<Element>).scrollIntoView?.({ block: 'start' });
    present(titleRef.current).focus({ preventScroll: true });
  }, [editing]);

  const celebrate = useJustWon(over && editing === null);
  const finished = over && editing === null;

  // Picks and numbers await answers (at least the smallest); ticks default no.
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

  // Each seat's numbers in one row a seat, under column heads, where there are several (a bid and tricks).
  const columns = rules.inputs.filter((i) => i.per === 'seat' && i.kind === 'number');
  const table = columns.length > 1;
  // A column whose numbers stay under three digits is one tap wide (44px), the rest 80px.
  const narrow = (input: Hands['inputs'][number]) => input.max < 100;
  const rowStyle = {
    gridTemplateColumns: `minmax(0,1fr) ${columns.map((i) => (narrow(i) ? '44px' : '80px')).join(' ')}`,
  };
  // What a hand's numbers should add to, said once they are all in.
  const issues = complete
    ? rules.inputs.flatMap((input) => {
        if (input.total === undefined) return [];
        const values = input.per === 'seat' ? draft.seats.map((s) => s[input.id]) : [draft.hand[input.id]];
        const sum = values.reduce((total, v) => total + num(v ?? ''), 0);
        return sum === input.total
          ? []
          : [`The ${input.label.toLowerCase()} add up to ${sum}. A hand has ${input.total}.`];
      })
    : [];

  if (!started) {
    return (
      <>
        {dialog}
        <PlayersSetup
          names={names}
          onRename={(i, name) => setNames(renameSeat(i, name))}
          onStart={() => setStarted(true)}
          remember={seatCount > 0}
          {...(seatCount === 0 && {
            label: 'Partnerships',
            placeholder: defaultName,
            nameLabel: (i: number) => `Partnership ${i + 1}`,
          })}
          lines={lines}
          slug={slug}
          part={part}
        />
      </>
    );
  }

  const tick = (text: string, onChange: (text: string) => void, label: string) => (
    <label className={checkClass}>
      <TickBox checked={text === '1'} onChange={(on) => onChange(on ? '1' : '0')} />
      <span>{label}</span>
    </label>
  );
  const number = (
    id: string,
    text: string,
    onChange: (text: string) => void,
    input: Hands['inputs'][number],
    label?: string,
    width?: string,
  ) => (
    <ScoreInput
      id={id}
      label={label}
      width={width}
      value={text}
      onChange={(e) => onChange(cleanInput(e.target.value, false, Math.min(SCORE_MAX, input.max)))}
    />
  );
  // A pick between the sides, or a number tapped rather than typed.
  const choice = (text: string, onChange: (text: string) => void, input: Hands['inputs'][number], label: string) => (
    <Choice
      label={label}
      options={
        input.kind === 'pick'
          ? sides.map((name, s) => ({ value: String(s), name, tone: toneOf(s) }))
          : Array.from({ length: input.max - input.min + 1 }, (_, n) => ({
              value: String(input.min + n),
              name: String(input.min + n),
            }))
      }
      value={text}
      onChange={onChange}
    />
  );
  const field = (
    id: string,
    text: string,
    onChange: (text: string) => void,
    input: Hands['inputs'][number],
    label: string,
  ) =>
    input.kind === 'tick' ? (
      tick(text, onChange, label)
    ) : input.kind === 'pick' || input.buttons ? (
      choice(text, onChange, input, label)
    ) : (
      <div className={rowClass}>
        <label className={playerLabelClass} htmlFor={id}>
          {label}
        </label>
        <div className={inputWrapClass}>{number(id, text, onChange, input)}</div>
      </div>
    );

  return (
    <>
      {dialog}
      <section aria-label="Standings" className={finished ? winGrowClass : undefined}>
        <ScoreCards
          label="Standings"
          cards={sides.map((name, i) => ({
            name,
            score: showScore(must(totals[i])),
            leads: over && leaders.includes(i),
            note:
              rules.counters.length > 0 ? (
                <span className={sheetSubClass}>
                  {rules.counters.map((c) => countOf(carry[c.id]?.[i] ?? 0, c.label)).join(', ')}
                </span>
              ) : undefined,
          }))}
        />
        {finished && (
          <div className={`mb-3 max-sm:mt-9 max-sm:mb-6 ${winGrowClass}`} data-win>
            <WinBanner
              celebrate={celebrate}
              headline={`${leaders.map((i) => sides[i]).join(' and ')} ${leaders.length > 1 ? 'tie for the win' : 'wins'}.`}
              detail={`${showScore(must(totals[must(leaders[0])]))} pts`}
              result={
                // Sides of seats are their players, each logged with the side's total.
                rules.seats
                  ? rules.seats.flatMap((seats, side) =>
                      seats.map((s) => ({
                        name: must(shown[s - 1]),
                        score: must(totals[side]),
                        won: leaders.includes(side),
                      })),
                    )
                  : sides.map((name, i) => ({ name, score: must(totals[i]), won: leaders.includes(i) }))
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
              <div key={input.id}>
                {field(
                  `${formId}-${input.id}`,
                  draft.hand[input.id] ?? '',
                  (t) => setHand(input.id, t),
                  input,
                  input.label,
                )}
              </div>
            ))}
          {table && (
            <div className="flex flex-col gap-2">
              <div className="grid items-center gap-2" style={rowStyle} aria-hidden="true">
                <span />
                {columns.map((input) => (
                  <span key={input.id} className={colHeadClass}>
                    {input.label}
                  </span>
                ))}
              </div>
              {draft.seats.map((values, seat) => (
                <div key={seat} className="grid items-center gap-2" style={rowStyle}>
                  <span className={`${seatNameClass} wrap-anywhere`} data-lint-input>
                    {shown[seat]}
                  </span>
                  {columns.map((input) => (
                    <div key={input.id}>
                      {number(
                        `${formId}-${input.id}-${seat}`,
                        values[input.id] ?? '',
                        (t) => setSeat(seat, input.id, t),
                        input,
                        `${shown[seat]} ${input.label.toLowerCase()}`,
                        narrow(input) ? 'w-11' : undefined,
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          {rules.inputs
            .filter((i) => i.per === 'seat' && !(table && i.kind === 'number'))
            .flatMap((input) =>
              draft.seats.map((values, seat) => (
                <div key={`${input.id}-${seat}`}>
                  {field(
                    `${formId}-${input.id}-${seat}`,
                    values[input.id] ?? '',
                    (t) => setSeat(seat, input.id, t),
                    input,
                    `${shown[seat]}: ${input.label.toLowerCase()}`,
                  )}
                </div>
              )),
            )}
          {issues.map((issue) => (
            <Notice key={issue} tone="warning">
              {issue}
            </Notice>
          ))}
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
