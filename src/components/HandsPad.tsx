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

type HandsInput = Hands['inputs'][number];

/** Whether the rounds played end the game: its count of hands, or a side at the target. */
function handsAreOver(rules: Hands, rounds: number, totals: readonly number[]): boolean {
  if (rounds === 0) return false;
  if (rules.rounds !== null) return rounds >= rules.rounds;
  const { target } = rules;
  return target !== null && totals.some((t) => t >= target);
}

// Picks and numbers await answers (at least the smallest); ticks default no.
const filled = (input: HandsInput, text: string | undefined) =>
  input.kind === 'tick' || ((text ?? '') !== '' && Number(text) >= input.min);

const isComplete = (rules: Hands, draft: Draft) =>
  rules.inputs.every((input) =>
    input.per === 'hand'
      ? filled(input, draft.hand[input.id])
      : draft.seats.every((seat) => filled(input, seat[input.id])),
  );

/** The draft's texts as the hand's numbers. */
function handEntry(rules: Hands, draft: Draft): HandEntry {
  const numbers = (per: HandsInput['per'], texts: Record<string, string>) =>
    Object.fromEntries(rules.inputs.filter((i) => i.per === per).map((i) => [i.id, num(texts[i.id] ?? '')]));
  return { hand: numbers('hand', draft.hand), seats: draft.seats.map((seat) => numbers('seat', seat)) };
}

/** What a hand's numbers should add to, said once they are all in. */
const totalIssues = (rules: Hands, draft: Draft): string[] =>
  rules.inputs.flatMap((input) => {
    if (input.total === undefined) return [];
    const values = input.per === 'seat' ? draft.seats.map((s) => s[input.id]) : [draft.hand[input.id]];
    const sum = values.reduce((total, v) => total + num(v ?? ''), 0);
    return sum === input.total ? [] : [`The ${input.label.toLowerCase()} add up to ${sum}. A hand has ${input.total}.`];
  });

/** A round's numbers as the texts that edit them. */
const asTexts = (entry: Record<string, number>) =>
  Object.fromEntries(Object.entries(entry).map(([k, v]) => [k, String(v)]));

interface NumberEntry {
  id: string;
  text: string;
  onChange: (text: string) => void;
  input: HandsInput;
}

function HandsNumber({ id, text, onChange, input, label, width }: NumberEntry & { label?: string; width?: string }) {
  return (
    <ScoreInput
      id={id}
      label={label}
      width={width}
      value={text}
      onChange={(e) => onChange(cleanInput(e.target.value, false, Math.min(SCORE_MAX, input.max)))}
    />
  );
}

/** One input of a hand: a tick, a pick or tapped number, or a typed one. */
function HandsField({ id, text, onChange, input, label, sides }: NumberEntry & { label: string; sides: string[] }) {
  if (input.kind === 'tick') {
    return (
      <label className={checkClass}>
        <TickBox checked={text === '1'} onChange={(on) => onChange(on ? '1' : '0')} />
        <span>{label}</span>
      </label>
    );
  }
  // A pick between the sides, or a number tapped rather than typed.
  if (input.kind === 'pick' || input.buttons) {
    return (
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
  }
  return (
    <div className={rowClass}>
      <label className={playerLabelClass} htmlFor={id}>
        {label}
      </label>
      <div className={inputWrapClass}>
        <HandsNumber id={id} text={text} onChange={onChange} input={input} />
      </div>
    </div>
  );
}

/** A hand's inputs: the hand's own, a table of each seat's numbers where there are several, then the rest. */
function HandsInputs({
  formId,
  rules,
  draft,
  shown,
  sides,
  setHand,
  setSeat,
}: {
  formId: string;
  rules: Hands;
  draft: Draft;
  shown: string[];
  sides: string[];
  setHand: (id: string, text: string) => void;
  setSeat: (seat: number, id: string, text: string) => void;
}) {
  // Each seat's numbers in one row a seat, under column heads, where there are several (a bid and tricks).
  const columns = rules.inputs.filter((i) => i.per === 'seat' && i.kind === 'number');
  const table = columns.length > 1;
  // A column whose numbers stay under three digits is one tap wide (44px), the rest 80px.
  const narrow = (input: HandsInput) => input.max < 100;
  const rowStyle = {
    gridTemplateColumns: `minmax(0,1fr) ${columns.map((i) => (narrow(i) ? '44px' : '80px')).join(' ')}`,
  };
  return (
    <>
      {rules.inputs
        .filter((i) => i.per === 'hand')
        .map((input) => (
          <div key={input.id}>
            <HandsField
              id={`${formId}-${input.id}`}
              text={draft.hand[input.id] ?? ''}
              onChange={(t) => setHand(input.id, t)}
              input={input}
              label={input.label}
              sides={sides}
            />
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
                  <HandsNumber
                    id={`${formId}-${input.id}-${seat}`}
                    text={values[input.id] ?? ''}
                    onChange={(t) => setSeat(seat, input.id, t)}
                    input={input}
                    label={`${shown[seat]} ${input.label.toLowerCase()}`}
                    width={narrow(input) ? 'w-11' : undefined}
                  />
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
              <HandsField
                id={`${formId}-${input.id}-${seat}`}
                text={values[input.id] ?? ''}
                onChange={(t) => setSeat(seat, input.id, t)}
                input={input}
                label={`${shown[seat]}: ${input.label.toLowerCase()}`}
                sides={sides}
              />
            </div>
          )),
        )}
    </>
  );
}

/** The sides' totals with their counters, and the winner once the last hand is in. */
function HandsStandings({
  rules,
  sides,
  shown,
  totals,
  carry,
  leaders,
  over,
  finished,
  celebrate,
}: {
  rules: Hands;
  sides: string[];
  shown: string[];
  totals: number[];
  carry: ReturnType<typeof scoreHands>['carry'];
  leaders: number[];
  over: boolean;
  finished: boolean;
  celebrate: boolean;
}) {
  return (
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
  );
}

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
  const over = handsAreOver(rules, rounds.length, totals);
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
      hand: asTexts(r.hand),
      seats: r.seats.map(asTexts),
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

  const complete = isComplete(rules, draft);
  const setHand = (id: string, text: string) => setDraft((d) => ({ ...d, hand: { ...d.hand, [id]: text } }));
  const setSeat = (seat: number, id: string, text: string) =>
    setDraft((d) => ({ ...d, seats: d.seats.map((s, i) => (i === seat ? { ...s, [id]: text } : s)) }));

  const issues = complete ? totalIssues(rules, draft) : [];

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

  return (
    <>
      {dialog}
      <HandsStandings
        rules={rules}
        sides={sides}
        shown={shown}
        totals={totals}
        carry={carry}
        leaders={leaders}
        over={over}
        finished={finished}
        celebrate={celebrate}
      />

      {(!over || editing !== null) && (
        <RoundForm
          formId={formId}
          titleRef={titleRef}
          title={editing === null ? roundName(rounds.length) : `Fix ${roundName(editing).toLowerCase()}`}
        >
          <HandsInputs
            formId={formId}
            rules={rules}
            draft={draft}
            shown={shown}
            sides={sides}
            setHand={setHand}
            setSeat={setSeat}
          />
          {issues.map((issue) => (
            <Notice key={issue} tone="warning">
              {issue}
            </Notice>
          ))}
          <RoundActions
            editing={editing !== null}
            onDelete={remove}
            onCancel={cancel}
            onSave={() => saveRound(handEntry(rules, draft))}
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
