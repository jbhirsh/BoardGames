import { useId, useMemo, useState, type ReactNode } from 'react';
import { discardCard, saveCard, type OwnerCard } from '../client/gameCardsApi';
import {
  plainRule,
  seatsOf,
  type CalculatorJson,
  type CardKind,
  type ScoringJson,
  type SetupCardJson,
} from '../data/gameCards';
import { Link } from 'react-router';
import { codeHasPart } from '../data/codeCards';
import { scorePadPath } from '../data/scoreCalculators';
import { setupCardFor } from '../data/setup';
import type { SetupCard } from '../data/setupTypes';
import { useConfirm } from './ConfirmSheet';
import { addRow, cardOf, isChanged, rowsOf, type EditKind, type Row } from '../utils/cardEdit';
import { calculatorInputs, customOf, PART_NAMES, partStatus, type PartStatus } from '../utils/cardsRow';
import CalculatorNote from './CalculatorNote';
import OpenIssueLink from './OpenIssueLink';
import { customCalculatorIssueUrl } from '../utils/toolIdeaIssue';
import CalculatorPreview from './CalculatorPreview';
import {
  pillBaseClass,
  pillTightClass,
  sparkle,
  statusAlert,
  statusCheck,
  statusDiamond,
  statusDot,
} from './editRowParts';
import { ChevronIcon, CheckIcon } from './Icons';
import LineEditor from './LineEditor';
import Notice from './Notice';
import Segmented from './Segmented';
import SheetFrame from './SheetFrame';
import StatusLine from './StatusLine';
import { tapTargetClass } from './sharedClasses';

const MARKS: Record<NonNullable<PartStatus['mark']>, ReactNode> = {
  check: statusCheck,
  alert: statusAlert,
  diamond: statusDiamond,
  dot: statusDot,
};

const EDITABLE = ['setup', 'scoring'] as const;
const PARTS: readonly CardKind[] = ['setup', 'scoring', 'calculator'];
/** What the buttons of a part call it: "Approve rules". */
const SHORT: Record<CardKind, string> = { setup: 'setup', scoring: 'rules', calculator: 'calculator' };

const chipClass =
  'inline-flex h-6 w-22 flex-none items-center justify-center gap-1 rounded-control bg-blue-bg text-[12px] font-semibold text-blue [&_svg]:size-3 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 [&_svg]:text-ok-fg';
/** A line of a part, on the 4px scale: 12px above and below its 20px line (and its 16px note). */
const lineClass = 'flex items-center gap-3 border-t border-border px-4 py-3 text-[14px] leading-5 text-text';
/** The rulebook's own words under a line, in italics so a quote reads as one. */
const quoteClass = 'mt-1 block border-l-2 border-border2 pl-2 text-[12px] leading-4 text-text2 italic';
const noteClass = 'block text-[12px] leading-4 text-text2';

/** Letters and digits only, lower case: two texts that differ only in quote marks, spacing or markup compare equal. */
const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The rulebook's words under a line: when the line is that very sentence, it
 * says "Direct quote" instead of printing it twice; when the line is
 * paraphrased, the full sentence it comes from.
 */
function Quote({ quote, line }: { quote: string; line: string }) {
  if (words(quote) === words(line)) return <span className={noteClass}>Direct quote</span>;
  return <q className={quoteClass}>{quote}</q>;
}
const buttonBase =
  'min-w-0 flex-1 cursor-pointer border px-3 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:opacity-60';
/** A part's own Discard and Approve: 32px to look at, with a 44px tap area around each. */
const buttonClass = `rounded-lg ${buttonBase}`;
const partButtonClass = `h-8 ${buttonClass} ${tapTargetClass}`;
/** Discard and Edit as one split button: Discard on the left, Edit on the right, sharing one edge. */
const splitLeftClass = `h-8 rounded-l-lg ${buttonBase} ${tapTargetClass}`;
const splitRightClass = `h-8 rounded-r-lg border-l-0! ${buttonBase} ${tapTargetClass}`;
/** The pinned Discard all and Approve all: 44px. */
const footButtonClass = `h-8 ${buttonClass} ${tapTargetClass}`;

/** A line's page, the way the setup card and Scoring Rules draw it: the rulebook's own words were checked on that page. */
function Chip({ page }: { page: number }) {
  return (
    <span className={chipClass}>
      <CheckIcon />
      <span>p.{page}</span>
    </span>
  );
}

/** The setup card's row of player counts in the app (Segmented, one chip each). */
function CountPicker({
  counts,
  value,
  onChange,
}: {
  counts: readonly number[];
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <Segmented
      fill
      label="Players"
      value={String(value)}
      onChange={(k) => onChange(Number(k))}
      items={counts.map((n) => ({ key: String(n), label: n }))}
    />
  );
}

/** The setup card's New players / Experienced switch in the app. */
function LevelPicker({ experienced, onChange }: { experienced: boolean; onChange: (experienced: boolean) => void }) {
  return (
    <Segmented
      fill
      label="Setup for"
      value={experienced ? 'experienced' : 'new'}
      onChange={(v) => onChange(v === 'experienced')}
      items={[
        { key: 'new', label: 'New players' },
        { key: 'experienced', label: 'Experienced' },
      ]}
    />
  );
}

/** Markup as words: `**4**` blue, a number the player picker changes. */
function Marked({ text }: { text: string }) {
  return text.split(/\*\*(.+?)\*\*/).map((bit, i) =>
    i % 2 ? (
      <b key={i} className="font-semibold text-blue">
        {bit}
      </b>
    ) : (
      bit
    ),
  );
}

function SetupBody({ card }: { card: SetupCardJson }) {
  // The picker the setup card has in the app: the player count, and New players or Experienced where a line differs.
  const counts = useMemo(() => [...card.counts].sort((x, y) => x - y), [card.counts]);
  // Lines for some counts only are what the picker changes; with none, it would change nothing.
  const byCount = card.lines.some((l) => l.counts !== null) && counts.length > 1;
  const [players, setPlayers] = useState(counts[0]!);
  const [experienced, setExperienced] = useState(false);
  const shown = card.lines.filter(
    (l) =>
      (l.counts === null || l.counts.includes(players)) &&
      (l.level === null || (l.level === 'experienced') === experienced),
  );
  return (
    <>
      {(byCount || card.levels) && (
        <div className="flex flex-col gap-2 px-4 py-3">
          {byCount && <CountPicker counts={counts} value={players} onChange={setPlayers} />}
          {card.levels && <LevelPicker experienced={experienced} onChange={setExperienced} />}
        </div>
      )}
      <ul>
        {shown.map((l) => (
          <li key={l.id} className={lineClass}>
            <span className="min-w-0 flex-1">
              {l.text.map((t, i) =>
                typeof t === 'string' ? (
                  t
                ) : l.counts !== null ? (
                  // Blue marks what the player picker changes: a number in a line for some counts only.
                  <b key={i} className="font-semibold text-blue">
                    {t.n}
                  </b>
                ) : (
                  t.n
                ),
              )}
              {l.quote !== null && (
                <Quote quote={l.quote} line={l.text.map((t) => (typeof t === 'string' ? t : t.n)).join('')} />
              )}
            </span>
            {l.page !== null && <Chip page={l.page} />}
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * The Scoring Rules, with the count picker the setup card has where some rule
 * is for some counts only (the counts of the rules and of the setup card):
 * the rules for the chosen count, and a blue number only in such a rule.
 */
function ScoringBody({ card, setupCounts }: { card: ScoringJson; setupCounts: readonly number[] }) {
  const counts = useMemo(
    () => [...new Set([...setupCounts, ...card.rules.flatMap((r) => r.counts ?? [])])].sort((x, y) => x - y),
    [setupCounts, card.rules],
  );
  const byCount = card.rules.some((r) => r.counts !== null);
  const [players, setPlayers] = useState(counts[0]!);
  const shown = card.rules.filter((r) => r.counts === null || r.counts.includes(players));
  return (
    <>
      {byCount && (
        <div className="px-4 py-3">
          <CountPicker counts={counts} value={players} onChange={setPlayers} />
        </div>
      )}
      <ul>
        {shown.map((r) => (
          <li key={r.id} className={lineClass}>
            <span className="min-w-0 flex-1">
              {r.counts === null ? plainRule(r.text) : <Marked text={r.text} />}
              {r.end && <span className={noteClass}>When the game ends</span>}
              {r.quote !== null && <Quote quote={r.quote} line={r.text} />}
            </span>
            {r.page !== null && <Chip page={r.page} />}
          </li>
        ))}
      </ul>
    </>
  );
}

const IN_CODE = 'Written in code. This is what visitors see.';

/**
 * A part the game already has in code, read-only: its setup lines (the
 * card's first player count), or a link to its live pad for the Scoring
 * Rules and calculator. Code wins over a database card, so this is what
 * visitors see whatever the draft below says.
 */
function CodeBody({ gameId, kind }: { gameId: string; kind: CardKind }) {
  const card = kind === 'setup' ? setupCardFor(gameId) : undefined;
  const pad = scorePadPath(gameId);
  return (
    <>
      <p className="px-4 py-3 text-[12px] leading-4 text-text2">{IN_CODE}</p>
      {card && <CodeSetup card={card} />}
      {kind !== 'setup' && pad && (
        <div className="border-t border-border px-4 py-3 text-[14px] leading-5">
          <Link to={pad} className="font-semibold text-blue">
            Open the live pad
          </Link>
        </div>
      )}
    </>
  );
}

/** A code setup card's pickers and its lines, at the chosen count (the first one to start). */
function CodeSetup({ card }: { card: SetupCard }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [experienced, setExperienced] = useState(false);
  const players = chosen ?? card.counts[0]!;
  return (
    <>
      {(card.counts.length > 1 || card.levels) && (
        <div className="flex flex-col gap-2 px-4 pb-3">
          {card.counts.length > 1 && <CountPicker counts={card.counts} value={players} onChange={setChosen} />}
          {card.levels && <LevelPicker experienced={experienced} onChange={setExperienced} />}
        </div>
      )}
      <ul>
        {card.lines(players, experienced).map((l) => (
          <li key={l.id} className={lineClass}>
            <span className="min-w-0 flex-1">
              {l.text.map((t, i) =>
                typeof t === 'string' ? (
                  t
                ) : (
                  <b key={i} className="font-semibold text-blue">
                    {'n' in t ? t.n : t.pick}
                  </b>
                ),
              )}
            </span>
            {l.page !== undefined && <Chip page={l.page} />}
          </li>
        ))}
      </ul>
    </>
  );
}

const headingClass = 'text-[14px] leading-5 font-semibold text-text';
const hintClass = 'text-[12px] leading-4 text-text2';

/**
 * What the Score Calculator would be: for a playable type, the calculator
 * itself running on sample players (a preview that keeps nothing) and the
 * inputs it is given, each saying whether the scoring rules give its value or
 * the players type it; for a game with none, why, as the page shows it.
 */
function CalculatorBody({
  card,
  name,
  seats,
}: {
  card: CalculatorJson;
  name: string;
  /** The setup card's counts, when the game has one. */
  seats: { min: number; max: number } | undefined;
}) {
  if (card.type === 'none' || card.type === 'needs-custom')
    return (
      <div className="flex flex-col gap-3 px-4 py-3">
        {card.type === 'needs-custom' && (
          <p className={hintClass}>
            None of the calculators here (scoreboard, score sheet, teams) fits this game, so a new one has to be built.
          </p>
        )}
        <CalculatorNote game={name} calculator={card} ruleLines={[]} link={false} />
      </div>
    );
  return (
    <>
      <div className="flex flex-col gap-3 px-4 py-3">
        <div>
          <h3 className={headingClass}>Live preview</h3>
          <p className={hintClass}>Try it with sample players. Nothing here is saved.</p>
        </div>
        <CalculatorPreview card={card} name={name} />
      </div>
      <div className="border-t border-border">
        <div className="px-4 py-3">
          <h3 className={headingClass}>Inputs</h3>
          <p className={hintClass}>What the calculator is given, and whether the scoring rules give each value.</p>
        </div>
        <ul>
          {calculatorInputs(card, seats).map((input) => (
            <li key={input.text} className={lineClass}>
              <span className="min-w-0 flex-1">
                {input.text}
                {input.note !== null && <span className={noteClass}>{input.note}</span>}
                {input.quote !== null && <Quote quote={input.quote} line={input.text} />}
              </span>
              {input.page !== null && <Chip page={input.page} />}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/**
 * The review sheet (#517) the Setup and score row opens: the game's three
 * parts folded to a name and one line each, a chevron to open one, and each
 * part approved or discarded on its own (Approve all and Discard all stay
 * pinned). Every line carries the page whose words the server checked; a
 * line whose quote wasn't found was dropped before it got here (`unsourced`,
 * said under its part). The Score Calculator row previews the type
 * the card chose, and a game that needs a custom one says why and opens a
 * prefilled GitHub issue. Nothing shows to visitors until a part is approved.
 */
export default function ReviewCardsSheet({
  gameId,
  name,
  cards,
  unsourced,
  generating,
  drafting,
  onGenerate,
  onChange,
  onClose,
}: {
  gameId: string;
  name: string;
  cards: readonly OwnerCard[];
  unsourced: readonly { kind: string; text: string; reason: string }[];
  /** Claude is drafting parts now (from the row's Generate or this sheet's). */
  generating: boolean;
  /** The parts being drafted now; only their rows say so. */
  drafting: readonly CardKind[];
  /** Asks Claude to draft one part that has no card (never one that exists). */
  onGenerate: (kind: CardKind) => void;
  /** The parts as they stand after a save or a discard. */
  onChange: (cards: OwnerCard[]) => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<CardKind | null>(null);
  const [busy, setBusy] = useState(false);
  // The wait cursor only while a save runs; a button disabled for want of anything to do keeps the ordinary one.
  const cursor = busy ? 'disabled:cursor-wait' : 'disabled:cursor-default';
  const [error, setError] = useState<string | null>(null);
  /** What the sheet is doing, or has just done: "Saving 2 of 3…", then "Saved…". */
  const [status, setStatus] = useState<string | null>(null);
  const id = useId();
  const { ask, dialog } = useConfirm();
  /** Edit mode (#517): the lines of the setup card and the rules as text the owner changes, until Save. */
  const [editing, setEditing] = useState<EditKind | null>(null);
  const [rows, setRows] = useState<Partial<Record<EditKind, Row[]>>>({});
  /** The line just added, whose text area takes focus. */
  const [fresh, setFresh] = useState<string | null>(null);
  const byKind = new Map(cards.map((c) => [c.kind, c]));
  // A part the page can't read (card null) is only ever discarded: approving it would show visitors nothing.
  // A part the game has written in code is never approved either: code wins (data/codeCards.ts).
  const drafts = cards.filter((c) => c.status === 'draft' && c.card !== null && !codeHasPart(gameId, c.kind));
  const setupCard = byKind.get('setup')?.card as SetupCardJson | null | undefined;
  const setupCounts = setupCard?.counts ?? [];
  const seats = setupCard ? seatsOf(setupCard) : undefined;

  const editable = EDITABLE.filter((k) => byKind.get(k)?.card);
  const storedOf = (k: EditKind) => byKind.get(k)!.card as SetupCardJson | ScoringJson;
  /** The parts whose lines the owner has changed. */
  const changed = editable.filter((k) => k === editing && rows[k] && isChanged(k, storedOf(k), rows[k]));

  /** Edit mode for one part, from its own row: that row opens and its lines turn into text areas. */
  function startEdit(kind: EditKind) {
    setRows({ [kind]: rowsOf(kind, storedOf(kind)) });
    setEditing(kind);
    setError(null);
    setStatus(null);
    setOpen(kind);
  }

  function stopEdit() {
    setEditing(null);
    setRows({});
    setFresh(null);
  }

  /** Leaves edit mode, asking first where lines were changed: they are not saved yet. */
  function leave(then: () => void) {
    if (changed.length === 0) return then();
    ask({
      title: 'Discard your edits?',
      body: `Your changes to ${changed.map((k) => PART_NAMES[k]).join(', ')} are not saved yet.`,
      yes: 'Discard edits',
      danger: true,
      run: then,
    });
  }

  /** Saves each changed part as it was (a draft stays a draft, an approved part stays approved). */
  async function saveEdits() {
    if (changed.length === 0) return stopEdit();
    const built = changed.map((k) => ({ k, next: cardOf(k, storedOf(k), rows[k]!) }));
    const bad = built.find((b) => 'problem' in b.next);
    if (bad && 'problem' in bad.next) return setError(`${PART_NAMES[bad.k]}: ${bad.next.problem}`);
    setBusy(true);
    setError(null);
    let now = [...cards];
    let left = rows;
    let done = 0;
    for (const { k, next } of built) {
      setStatus(`Saving ${done + 1} of ${built.length}…`);
      const approved = byKind.get(k)!.status === 'approved';
      const result = await saveCard(gameId, k, JSON.stringify((next as { card: object }).card), approved);
      if (!result.ok) {
        setError(result.error);
        break;
      }
      done += 1;
      const saved = result.data;
      if (saved) {
        now = now.map((c) => (c.kind === k ? saved : c));
        left = { ...left, [k]: rowsOf(k, saved.card as SetupCardJson | ScoringJson) };
      }
    }
    setBusy(false);
    setStatus(
      done === 0
        ? null
        : `Saved ${built
            .slice(0, done)
            .map((b) => PART_NAMES[b.k])
            .join(', ')}.`,
    );
    if (done === built.length) stopEdit();
    else setRows(left);
    onChange(now);
  }

  /** One part approved, or the part discarded; stops at the first refusal and says it. */
  async function settle(kinds: readonly CardKind[], approve: boolean) {
    setBusy(true);
    setError(null);
    let now = [...cards];
    let done = 0;
    for (const kind of kinds) {
      setStatus(`${approve ? 'Saving' : 'Discarding'} ${done + 1} of ${kinds.length}…`);
      const part = byKind.get(kind)!;
      const result = approve ? await saveCard(gameId, kind, part.body, true) : await discardCard(gameId, kind);
      if (!result.ok) {
        setError(result.error);
        break;
      }
      done += 1;
      now = approve
        ? now.map((c) => (c.kind === kind && result.data ? result.data : c))
        : now.filter((c) => c.kind !== kind);
    }
    setBusy(false);
    // After a refusal only the error shows (the parts saved before it are in `onChange`'s cards).
    setStatus(
      done < kinds.length
        ? null
        : `${approve ? 'Saved. Visitors now see' : 'Discarded'} ${kinds.map((k) => PART_NAMES[k]).join(', ')}.`,
    );
    // A part just approved or discarded folds shut: it is done.
    if (done > 0) setOpen(null);
    onChange(now);
  }

  /** Discards the parts, asking first where one is approved: visitors lose it at once. */
  function discard(kinds: readonly CardKind[]) {
    const shown = kinds.filter((k) => byKind.get(k)!.status === 'approved');
    if (shown.length === 0) return void settle(kinds, false);
    const names = shown.map((k) => PART_NAMES[k]).join(', ');
    ask({
      title: kinds.length > 1 ? 'Discard all the cards?' : `Discard ${PART_NAMES[kinds[0]!]}?`,
      body: `Visitors stop seeing ${names} as soon as it is gone, and it has to be generated again.`,
      yes: 'Discard',
      danger: true,
      run: () => void settle(kinds, false),
    });
  }

  /** Asks first, then drafts the part again; an edit not yet saved is asked about before it goes. */
  function regenerate(kind: CardKind) {
    const go = () =>
      ask({
        title: `Regenerate ${PART_NAMES[kind]}?`,
        body: 'This draft is replaced with a new one drafted from the rulebook.',
        yes: 'Regenerate',
        run: () => onGenerate(kind),
      });
    if (editing === null) go();
    else
      leave(() => {
        stopEdit();
        go();
      });
  }

  const body = (kind: CardKind, part: OwnerCard): ReactNode => {
    const card = part.card;
    if (!card) return null;
    if (editing === kind && rows[kind])
      return (
        <LineEditor
          kind={kind}
          rows={rows[kind]}
          fresh={fresh}
          onChange={(next) => setRows((prev) => ({ ...prev, [kind]: next }))}
          onAdd={() => {
            const next = addRow(kind, rows[kind]!, storedOf(kind));
            setRows((prev) => ({ ...prev, [kind]: next }));
            setFresh(next.at(-1)!.key);
          }}
        />
      );
    if (kind === 'setup') return <SetupBody card={card as SetupCardJson} />;
    if (kind === 'scoring') return <ScoringBody card={card as ScoringJson} setupCounts={setupCounts} />;
    return <CalculatorBody card={card as CalculatorJson} name={name} seats={seats} />;
  };

  return (
    <>
      <SheetFrame
        title="Review cards"
        label={`Review cards for ${name}`}
        onClose={() => (editing !== null ? leave(onClose) : onClose())}
        busy={busy}
        footer={
          editing !== null ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`${footButtonClass} ${cursor} border-border bg-transparent text-dark`}
                disabled={busy}
                onClick={() => leave(stopEdit)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`${footButtonClass} ${cursor} border-blue-fill bg-blue-fill text-on-fill`}
                disabled={busy || changed.length === 0}
                onClick={() => void saveEdits()}
              >
                Save
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`${footButtonClass} ${cursor} border-danger-border bg-danger-bg text-danger-fg`}
                disabled={busy || cards.length === 0}
                onClick={() => discard(cards.map((c) => c.kind))}
              >
                Discard all
              </button>
              <button
                type="button"
                className={`${footButtonClass} ${cursor} border-blue-fill bg-blue-fill text-on-fill`}
                disabled={busy || drafts.length === 0}
                onClick={() =>
                  void settle(
                    drafts.map((c) => c.kind),
                    true,
                  )
                }
              >
                Approve all
              </button>
            </div>
          )
        }
      >
        {error && <Notice tone="error">{error}</Notice>}
        {status && <Notice tone="info">{status}</Notice>}
        <div className="shrink-0 divide-y divide-border overflow-hidden rounded-panel border border-border bg-surface">
          {PARTS.map((kind) => {
            const part = byKind.get(kind);
            const left = unsourced.filter((u) => u.kind === kind);
            const panel = `${id}-${kind}`;
            const inCode = codeHasPart(gameId, kind);
            const status: PartStatus = inCode
              ? { tone: 'ok', mark: 'check', text: 'Written in code' }
              : partStatus(kind, part, left.length);
            const unfolded = open === kind && (part !== undefined || inCode);
            const custom = kind === 'calculator' && part ? customOf([part]) : null;
            // A draft can be drafted again; an approved part is never replaced (discard it first); a part in code wins.
            const regenerates = part?.status === 'draft' && part.card !== null && !inCode;
            return (
              <section key={kind} aria-label={PART_NAMES[kind]}>
                {/* The row's own box: its buttons centre on this header, never on the part's open panel below. */}
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={unfolded}
                    aria-controls={panel}
                    disabled={part === undefined && !inCode}
                    onClick={() => setOpen(unfolded ? null : kind)}
                    className={`flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue disabled:cursor-default`}
                  >
                    {/* The Regenerate pill sits left of the chevron: the words leave room for it. */}
                    <span className={`min-w-0 leading-4 ${regenerates ? 'mr-30' : ''}`}>
                      <span className="block text-[16px] leading-5 text-text">{PART_NAMES[kind]}</span>
                      <StatusLine live={false} tone={status.tone} icon={status.mark ? MARKS[status.mark] : null}>
                        {status.text}
                      </StatusLine>
                    </span>
                    {(part || inCode) && <ChevronIcon open={unfolded} />}
                  </button>
                  {regenerates && (
                    <span className="absolute top-1/2 right-11 -translate-y-1/2">
                      <button
                        type="button"
                        className={pillTightClass}
                        aria-label={`Regenerate ${PART_NAMES[kind]}`}
                        disabled={busy || generating}
                        onClick={() => regenerate(kind)}
                      >
                        {sparkle}
                        Regenerate
                      </button>
                    </span>
                  )}
                  {!part && !inCode && (
                    <button
                      type="button"
                      className={`${pillBaseClass} absolute top-1/2 right-4 -translate-y-1/2`}
                      aria-label={`Generate ${PART_NAMES[kind]}`}
                      disabled={generating || busy}
                      onClick={() => onGenerate(kind)}
                    >
                      {sparkle}
                      {generating && drafting.includes(kind) ? 'Drafting…' : 'Generate'}
                    </button>
                  )}
                </div>
                {inCode && !part && (
                  <div id={panel} hidden={!unfolded}>
                    <CodeBody gameId={gameId} kind={kind} />
                  </div>
                )}
                {part && (
                  <div id={panel} hidden={!unfolded}>
                    {inCode && <CodeBody gameId={gameId} kind={kind} />}
                    {inCode && (
                      <p className="border-t border-border px-4 py-3 text-[12px] leading-4 text-text2">
                        The generated draft below is not shown to visitors.
                      </p>
                    )}
                    {body(kind, part)}
                    {left.length > 0 && (
                      <div className="border-t border-border px-4 py-3">
                        <Notice tone="warning">
                          Left out, quote not found on its page: {left.map((u) => u.text).join('; ')}
                        </Notice>
                      </div>
                    )}
                    {custom && (
                      <div className="border-t border-border px-4 py-3">
                        <OpenIssueLink
                          href={customCalculatorIssueUrl(name, custom.reason, custom.source?.page)}
                          className={`${partButtonClass} flex w-full items-center justify-center gap-1.5 border-border bg-transparent text-dark`}
                        />
                      </div>
                    )}
                    {editing !== kind && (
                      <div className="flex gap-3 border-t border-border px-4 py-3">
                        {kind !== 'calculator' && part.card ? (
                          <div className="flex min-w-0 flex-1">
                            <button
                              type="button"
                              className={`${splitLeftClass} ${cursor} border-danger-border bg-danger-bg text-danger-fg`}
                              aria-label={`Discard ${SHORT[kind]}`}
                              disabled={busy}
                              onClick={() => discard([kind])}
                            >
                              Discard
                            </button>
                            <button
                              type="button"
                              className={`${splitRightClass} ${cursor} border-border bg-transparent text-dark`}
                              aria-label={`Edit ${SHORT[kind]}`}
                              disabled={busy}
                              onClick={() =>
                                editing === null
                                  ? startEdit(kind)
                                  : leave(() => {
                                      stopEdit();
                                      startEdit(kind);
                                    })
                              }
                            >
                              Edit
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className={`${partButtonClass} ${cursor} border-danger-border bg-danger-bg text-danger-fg`}
                            disabled={busy}
                            onClick={() => discard([kind])}
                          >
                            Discard {SHORT[kind]}
                          </button>
                        )}
                        {part.status === 'draft' && part.card !== null && codeHasPart(gameId, kind) && (
                          <p className="min-w-0 flex-1 self-center text-[12px] leading-4 text-text2">
                            This game already has its {PART_NAMES[kind]} written in code, which wins, so this one can't
                            be approved.
                          </p>
                        )}
                        {part.status === 'draft' && part.card !== null && !codeHasPart(gameId, kind) && (
                          <button
                            type="button"
                            className={`${partButtonClass} ${cursor} border-blue-fill bg-blue-fill text-on-fill`}
                            disabled={busy}
                            onClick={() => void settle([kind], true)}
                          >
                            Approve {SHORT[kind]}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </SheetFrame>
      {dialog}
    </>
  );
}
