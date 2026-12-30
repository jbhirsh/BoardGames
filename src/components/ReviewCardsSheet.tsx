import { useId, useMemo, useState, type ReactNode } from 'react';
import { discardCard, saveCard, type OwnerCard } from '../client/gameCardsApi';
import {
  HOWTO_SECTIONS,
  plainRule,
  seatsOf,
  type CalculatorJson,
  type CardKind,
  type HowtoJson,
  type ScoringJson,
  type SetupCardJson,
} from '../data/gameCards';
import { cardKeyOf } from '../data/pads';
import { lacksKingdom } from '../data/kingdomLine';
import { scorePadFor } from '../data/scoreCalculators';
import { useConfirm } from './ConfirmSheet';
import {
  addRow,
  cardOf,
  factsOf,
  isChanged,
  outcomeNote,
  rowsOf,
  type EditKind,
  type Facts,
  type Row,
} from '../utils/cardEdit';
import { setupToText } from '../data/lineMarks';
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
import { BinIcon, ChevronIcon, PencilIcon } from './Icons';
import { Chip, MoreEvidence, noteClass, Quote } from './CardEvidence';
import { SetupFactsEditor, SetupFactsView } from './SetupFacts';
import LineEditor from './LineEditor';
import LineText from './LineText';
import RulePieces from './RulePieces';
import LongNotes from './LongNotes';
import Notice from './Notice';
import Segmented from './Segmented';
import SheetFrame from './SheetFrame';
import StatusLine from './StatusLine';
import { tapTargetClass } from './sharedClasses';
import { must } from '../../shared/must.ts';

const MARKS: Record<NonNullable<PartStatus['mark']>, ReactNode> = {
  check: statusCheck,
  alert: statusAlert,
  diamond: statusDiamond,
  dot: statusDot,
};

const EDITABLE = ['setup', 'scoring', 'howto'] as const;
const PARTS: readonly CardKind[] = ['setup', 'scoring', 'calculator', 'howto'];
/** What the buttons of a part call it: "Approve rules". */
const SHORT: Record<CardKind, string> = {
  setup: 'setup',
  scoring: 'rules',
  calculator: 'calculator',
  howto: 'how to play',
};

/** A line of a part, on the 4px scale: 12px above and below its 20px line (and its 16px note). */
const lineClass =
  'flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-4 py-3 text-[14px] leading-5 text-text';
const buttonBase =
  'min-w-0 flex-1 cursor-pointer border px-3 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:opacity-60';
/** A part's own Discard and Approve: 32px to look at, with a 44px tap area around each. */
const buttonClass = `rounded-lg ${buttonBase}`;
const partButtonClass = `h-8 ${buttonClass} ${tapTargetClass}`;
/** Discard and Edit as one split button: Discard on the left, Edit on the right, sharing one edge. */
const splitLeftClass = `flex h-8 w-11 shrink-0 items-center justify-center rounded-l-lg px-0! ${buttonBase} ${tapTargetClass}`;
const splitRightClass = `flex h-8 w-11 shrink-0 items-center justify-center rounded-r-lg border-l-0! pr-0! pl-[1.5px]! ${buttonBase} ${tapTargetClass}`;
/** The pinned Discard all and Approve all: 32px to look at, with a 44px tap area. */
const footButtonClass = `h-8 ${buttonClass} ${tapTargetClass}`;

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

/** A setup line's words with every number and pick as plain text, to compare with its quote. */
const plainText = (l: { text: readonly (string | { n: string } | { pick: string })[] }) =>
  l.text.map((t) => (typeof t === 'string' ? t : 'n' in t ? t.n : t.pick)).join('');

/** What is over a writing limit in a line of the part, by the line's id. */
type NotesOf = (line: string) => readonly string[];

/** The first line with something over a limit, which the part opens on: the pickers may hide it otherwise. */
const firstLong = <L extends { id: string }>(lines: readonly L[], notesOf: NotesOf) =>
  lines.find((l) => notesOf(l.id).length > 0);
/** The player count a part opens on: the lowest, or the lowest `line` is for. */
const openingCount = (counts: readonly number[], line: { counts: readonly number[] | null } | undefined) =>
  counts.find((n) => line?.counts?.includes(n)) ?? counts[0] ?? 0;

function SetupBody({ card, notesOf }: { card: SetupCardJson; notesOf: NotesOf }) {
  // The app setup card's picker: player count, and New players or Experienced where lines differ.
  const counts = [...card.counts].sort((x, y) => x - y);
  // Lines for some counts only are what the picker changes; with none, it would change nothing.
  const byCount = card.lines.some((l) => l.counts !== null) && counts.length > 1;
  const long = firstLong(card.lines, notesOf);
  const [players, setPlayers] = useState(openingCount(counts, long));
  const [experienced, setExperienced] = useState(long?.level === 'experienced');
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
            <div className="min-w-0 flex-1">
              {/* Blue marks what the player picker changes: a number in a line for some counts only. */}
              <LineText text={l.counts === null ? plainRule(plainText(l)) : setupToText(l.text)} />
              <LongNotes notes={notesOf(l.id)} />
              {l.sources[0] && <Quote quote={l.sources[0].quote} line={plainText(l)} />}
            </div>
            {l.sources[0] && <Chip page={l.sources[0].page} endPage={l.sources[0].endPage} />}
            <MoreEvidence sources={l.sources} line={plainText(l)} />
          </li>
        ))}
      </ul>
      <SetupFactsView card={card} notesOf={notesOf} />
    </>
  );
}

/**
 * Scoring Rules, with a count picker when some rule is count-specific (counts from rules and setup
 * card). Blue numbers mark only those rules.
 */
function ScoringBody({
  card,
  setupCounts,
  notesOf,
}: {
  card: ScoringJson;
  setupCounts: readonly number[];
  notesOf: NotesOf;
}) {
  const counts = useMemo(
    () => [...new Set([...setupCounts, ...card.rules.flatMap((r) => r.counts ?? [])])].sort((x, y) => x - y),
    [setupCounts, card.rules],
  );
  const byCount = card.rules.some((r) => r.counts !== null);
  const [players, setPlayers] = useState(openingCount(counts, firstLong(card.rules, notesOf)));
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
            <div className="min-w-0 flex-1">
              <LineText text={plainRule(r.text, r.counts)} />
              {outcomeNote(r) && <span className={noteClass}>{outcomeNote(r)}</span>}
              <LongNotes notes={notesOf(r.id)} />
              {r.sources[0] && <Quote quote={r.sources[0].quote} line={r.text} />}
            </div>
            {r.sources[0] && <Chip page={r.sources[0].page} endPage={r.sources[0].endPage} />}
            <MoreEvidence sources={r.sources} line={r.text} />
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * How to play lines by section, with a count picker when some line is count-specific (blue numbers
 * only there).
 */
function HowtoBody({
  card,
  setupCounts,
  notesOf,
}: {
  card: HowtoJson;
  setupCounts: readonly number[];
  notesOf: NotesOf;
}) {
  const counts = [...new Set([...setupCounts, ...card.lines.flatMap((l) => l.counts ?? [])])].sort((x, y) => x - y);
  const byCount = card.lines.some((l) => l.counts !== null);
  const [players, setPlayers] = useState(openingCount(counts, firstLong(card.lines, notesOf)));
  const shown = card.lines.filter((l) => l.counts === null || l.counts.includes(players));
  return (
    <>
      {/* The level between the sheet's title and the sections', for a screen reader. */}
      <h3 className="sr-only">Preview</h3>
      {byCount && (
        <div className="px-4 py-3">
          <CountPicker counts={counts} value={players} onChange={setPlayers} />
        </div>
      )}
      {HOWTO_SECTIONS.map(({ key, title }) => {
        const lines = shown.filter((l) => l.section === key);
        return (
          lines.length > 0 && (
            <section key={key}>
              <h4 className="border-t border-border px-4 pt-3 text-[14px] font-semibold text-text">{title}</h4>
              <ul>
                {lines.map((l) => (
                  <li
                    key={l.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[14px] leading-5 text-text"
                  >
                    <div className="min-w-0 flex-1">
                      <LineText text={plainRule(l.text, l.counts)} />
                      <LongNotes notes={notesOf(l.id)} />
                      {l.sources[0] && <Quote quote={l.sources[0].quote} line={l.text} />}
                    </div>
                    {l.sources[0] && <Chip page={l.sources[0].page} endPage={l.sources[0].endPage} />}
                    <MoreEvidence sources={l.sources} line={l.text} />
                  </li>
                ))}
              </ul>
            </section>
          )
        );
      })}
    </>
  );
}

const headingClass = 'text-[14px] leading-5 font-semibold text-text';
const hintClass = 'text-[14px] leading-5 text-text2';

/**
 * Previews the Score Calculator: playable types run on sample players, keeping nothing. It says
 * which inputs rules give or players type. Otherwise, why not.
 */
function CalculatorBody({
  card,
  name,
  cardKey,
  seats,
}: {
  card: CalculatorJson;
  name: string;
  /** The game, and its part after a dot. */
  cardKey: string;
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
        <CalculatorPreview card={card} name={name} cardKey={cardKey} />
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
                {input.sources[0] && <Quote quote={input.sources[0].quote} line={input.text} />}
              </span>
              {input.sources[0] && <Chip page={input.sources[0].page} endPage={input.sources[0].endPage} />}
              <MoreEvidence sources={input.sources} line={input.text} />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/**
 * The review sheet (#517): folded parts, each approved or discarded alone. Lines carry
 * server-checked pages; unfound quotes were dropped (`unsourced`). A line over a writing limit
 * says so. Custom calculators open a prefilled GitHub issue. Visitors see nothing until approved.
 */
export default function ReviewCardsSheet({
  gameId,
  part: partSlug = '',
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
  /** The sub-game or tab whose cards these are; '' for the game's own. The sheet's title names it when it is one (`name`). */
  part?: string;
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
  /** Nothing is saved, approved or discarded while Claude drafts: its answer would be laid over the older cards. */
  const locked = busy || generating;
  // Wait cursor only while saving; other disabled buttons keep the ordinary one.
  const cursor = busy ? 'disabled:cursor-wait' : 'disabled:cursor-default';
  const [error, setError] = useState<string | null>(null);
  /** What the sheet is doing, or has just done: "Saving 2 of 3…", then "Saved…". */
  const [status, setStatus] = useState<string | null>(null);
  const id = useId();
  const { ask, dialog } = useConfirm();
  /** Edit mode (#517): the lines of the setup card and the rules as text the owner changes, until Save. */
  const [editing, setEditing] = useState<EditKind | null>(null);
  const [rows, setRows] = useState<Partial<Record<EditKind, Row[]>>>({});
  /** The setup card's start and timer facts while its part is edited. */
  const [facts, setFacts] = useState<Facts | null>(null);
  /** The line just added, whose text area takes focus. */
  const [fresh, setFresh] = useState<string | null>(null);
  const byKind = new Map(cards.map((c) => [c.kind, c]));
  // A part the page can't read (card null) is only ever discarded: approving it would show visitors nothing.
  // Nor is a Dominion setup card that would drop its Choose Kingdom cards button (data/kingdomLine.ts).
  const blocked = (c: OwnerCard) =>
    c.kind === 'setup' && c.card !== null && lacksKingdom(gameId, partSlug, c.card as SetupCardJson);
  const drafts = cards.filter((c) => c.status === 'draft' && c.card !== null && !blocked(c));
  // A hand-coded pad, showing Scoring Rules but scoring by its own code.
  const codePad = scorePadFor(gameId, partSlug || undefined);
  /** Whether the pad shows an approved `kind` card. */
  const reaches = (kind: CardKind) => !codePad || kind !== 'calculator';
  const setupCard = byKind.get('setup')?.card as SetupCardJson | null | undefined;
  const setupCounts = setupCard?.counts ?? [];
  const seats = setupCard ? seatsOf(setupCard) : undefined;
  /** The counts a line can be for: the setup card's, and any a rule already names. */
  const editCounts = [
    ...new Set([
      ...setupCounts,
      ...((byKind.get('scoring')?.card as ScoringJson | undefined)?.rules.flatMap((r) => r.counts ?? []) ?? []),
    ]),
  ].toSorted((x, y) => x - y);

  const storedOf = (k: EditKind) => must(byKind.get(k)).card as SetupCardJson | ScoringJson | HowtoJson;
  /** The parts whose lines the owner has changed (`rows` holds only the part being edited, and none outside edit mode). */
  const changed = EDITABLE.filter((k) => rows[k] && isChanged(k, storedOf(k), rows[k], facts ?? undefined));

  /** Edit mode for one part, from its own row: that row opens and its lines turn into text areas. */
  function startEdit(kind: EditKind) {
    setRows({ [kind]: rowsOf(kind, storedOf(kind)) });
    setFacts(kind === 'setup' ? factsOf(storedOf(kind) as SetupCardJson) : null);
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
  function leave(then: () => void): boolean {
    if (changed.length === 0) {
      then();
      return true;
    }
    ask({
      title: 'Discard your edits?',
      body: `Your changes to ${changed.map((k) => PART_NAMES[k]).join(', ')} are not saved yet.`,
      yes: 'Discard edits',
      danger: true,
      run: then,
    });
    return false;
  }

  /** Saves each changed part as it was (a draft stays a draft, an approved part stays approved). */
  async function saveEdits() {
    const built = changed.map((k) => ({ k, next: cardOf(k, storedOf(k), must(rows[k]), facts ?? undefined) }));
    const bad = built.find((b) => 'problem' in b.next);
    if (bad && 'problem' in bad.next) return setError(`${PART_NAMES[bad.k]}: ${bad.next.problem}`);
    setBusy(true);
    setError(null);
    let now = [...cards];
    let done = 0;
    for (const { k, next } of built) {
      setStatus(`Saving ${done + 1} of ${built.length}…`);
      const approved = must(byKind.get(k)).status === 'approved';
      const result = await saveCard(gameId, k, JSON.stringify((next as { card: object }).card), approved, partSlug);
      if (!result.ok) {
        setError(result.error);
        break;
      }
      done += 1;
      const saved = result.data;
      if (saved) {
        now = now.map((c) => (c.kind === k ? saved : c));
      }
    }
    setBusy(false);
    setStatus(done === 0 ? null : `Saved ${built.map((b) => PART_NAMES[b.k]).join(', ')}.`);
    if (done === built.length) stopEdit();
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
      const part = must(byKind.get(kind));
      const result = approve
        ? await saveCard(gameId, kind, part.body, true, partSlug)
        : await discardCard(gameId, kind, partSlug);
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
    const named = (list: readonly CardKind[]) => list.map((k) => PART_NAMES[k]).join(', ');
    const seen = kinds.filter(reaches);
    let said = `Discarded ${named(kinds)}.`;
    if (approve && seen.length > 0) said = `Saved. Visitors now see ${named(seen)}.`;
    else if (approve) said = 'Saved. The pad keeps its own scoring.';
    setStatus(done < kinds.length ? null : said);
    // A part just approved or discarded folds shut: it is done.
    if (done > 0) setOpen(null);
    onChange(now);
  }

  /** Discards the parts, asking first where one is approved: visitors lose it at once. */
  function discard(kinds: readonly CardKind[]) {
    const shown = kinds.filter((k) => must(byKind.get(k)).status === 'approved');
    if (shown.length === 0) return void settle(kinds, false);
    const names = shown.map((k) => PART_NAMES[k]).join(', ');
    // The start and timer facts are the setup card's, so they go with it.
    const facts = shown.includes('setup') ? ' Who starts, teams and the timer go with Setup.' : '';
    ask({
      title: kinds.length > 1 ? 'Discard all the cards?' : `Discard ${PART_NAMES[must(kinds[0])]}?`,
      body: `Visitors stop seeing ${names} as soon as it is gone, and it has to be generated again.${facts}`,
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
        run: () => {
          stopEdit();
          onGenerate(kind);
        },
      });
    leave(go);
  }

  const body = (kind: CardKind, part: OwnerCard): ReactNode => {
    const card = part.card;
    if (!card) return null;
    // Only the part being edited has rows, and only setup, scoring and how to play ever do.
    const editKind = kind as EditKind;
    const lines = rows[editKind];
    if (lines)
      return (
        <>
          <LineEditor
            kind={editKind}
            rows={lines}
            counts={editCounts}
            fresh={fresh}
            onChange={(next) => setRows((prev) => ({ ...prev, [editKind]: next }))}
            onAdd={() => {
              const next = addRow(editKind, lines, storedOf(editKind));
              setRows((prev) => ({ ...prev, [editKind]: next }));
              setFresh(must(next.at(-1)).key);
            }}
          />
          {facts && <SetupFactsEditor facts={facts} card={part.card as SetupCardJson} onChange={setFacts} />}
        </>
      );
    const notesOf: NotesOf = (line) => part.tooLong.filter((l) => l.line === line).map((l) => l.note);
    if (kind === 'setup') return <SetupBody key={part.body} card={card as SetupCardJson} notesOf={notesOf} />;
    if (kind === 'scoring')
      return <ScoringBody key={part.body} card={card as ScoringJson} setupCounts={setupCounts} notesOf={notesOf} />;
    if (kind === 'howto')
      return <HowtoBody key={part.body} card={card as HowtoJson} setupCounts={setupCounts} notesOf={notesOf} />;
    return (
      <CalculatorBody card={card as CalculatorJson} name={name} cardKey={cardKeyOf(gameId, partSlug)} seats={seats} />
    );
  };

  return (
    <>
      <SheetFrame
        title={partSlug === '' ? 'Review cards' : `Review cards · ${name}`}
        label={`Review cards for ${name}`}
        onClose={() => leave(onClose)}
        busy={busy}
        footer={
          editing !== null ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`${footButtonClass} ${cursor} border-border bg-transparent text-dark`}
                disabled={locked}
                onClick={() => leave(stopEdit)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`${footButtonClass} ${cursor} border-blue-fill bg-blue-fill text-on-fill`}
                disabled={locked || changed.length === 0}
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
                disabled={locked || cards.length === 0}
                onClick={() => discard(cards.map((c) => c.kind))}
              >
                Discard all
              </button>
              <button
                type="button"
                className={`${footButtonClass} ${cursor} border-blue-fill bg-blue-fill text-on-fill`}
                disabled={locked || drafts.length === 0}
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
        <RulePieces slug={gameId} part={partSlug} shown>
          <div className="shrink-0 divide-y divide-border overflow-hidden rounded-panel border border-border bg-surface">
            {PARTS.map((kind) => {
              const part = byKind.get(kind);
              const left = unsourced.filter((u) => u.kind === kind);
              const panel = `${id}-${kind}`;
              const status: PartStatus =
                part?.status === 'approved' && part.card !== null && !reaches(kind)
                  ? { tone: 'warn', mark: 'dot', text: 'Approved · not on the pad' }
                  : partStatus(kind, part, left.length, new Set(part?.tooLong.map((l) => l.line)).size);
              const unfolded = open === kind && part !== undefined;
              const custom = part ? customOf([part]) : null;
              // A draft can be drafted again; an approved part is never replaced (discard it first).
              const regenerates = part?.status === 'draft' && part.card !== null;
              return (
                <section key={kind} aria-label={PART_NAMES[kind]}>
                  {/* The row's own box: its buttons centre on this header, never on the part's open panel below. */}
                  <div className="relative">
                    <button
                      type="button"
                      aria-expanded={unfolded}
                      aria-controls={panel}
                      disabled={part === undefined}
                      // Folding the part being edited ends the edit, asking first where lines were changed.
                      onClick={() =>
                        unfolded && editing === kind
                          ? void leave(() => {
                              stopEdit();
                              setOpen(null);
                            })
                          : setOpen(unfolded ? null : kind)
                      }
                      className={`flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue disabled:cursor-default`}
                    >
                      <span className="min-w-0 flex-1 leading-4">
                        <span className="block text-[16px] leading-5 text-text">{PART_NAMES[kind]}</span>
                        <StatusLine live={false} tone={status.tone} icon={status.mark ? MARKS[status.mark] : null}>
                          {status.text}
                        </StatusLine>
                      </span>
                      {/* The Regenerate pill sits left of the chevron, Generate at the row's end. An unseen copy keeps
                        words 8px clear at any text size. That keeps "Needs a custom calculator" on one line. */}
                      {(regenerates || !part) && (
                        <span
                          aria-hidden="true"
                          className={`${regenerates ? pillTightClass : pillBaseClass} invisible -ml-1`}
                        >
                          {sparkle}
                          {regenerates
                            ? 'Regenerate'
                            : generating && drafting.includes(kind)
                              ? 'Drafting…'
                              : 'Generate'}
                        </span>
                      )}
                      {part && <ChevronIcon open={unfolded} />}
                    </button>
                    {regenerates && (
                      <span className="absolute top-1/2 right-11 -translate-y-1/2">
                        <button
                          type="button"
                          className={pillTightClass}
                          aria-label={`Regenerate ${PART_NAMES[kind]}`}
                          disabled={locked}
                          onClick={() => regenerate(kind)}
                        >
                          {sparkle}
                          Regenerate
                        </button>
                      </span>
                    )}
                    {!part && (
                      <span className="absolute top-1/2 right-4 -translate-y-1/2">
                        <button
                          type="button"
                          className={pillBaseClass}
                          aria-label={`Generate ${PART_NAMES[kind]}`}
                          disabled={locked}
                          onClick={() => onGenerate(kind)}
                        >
                          {sparkle}
                          {generating && drafting.includes(kind) ? 'Drafting…' : 'Generate'}
                        </button>
                      </span>
                    )}
                  </div>
                  {part && (
                    <div id={panel} hidden={!unfolded}>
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
                            href={customCalculatorIssueUrl(name, custom.reason, custom.sources[0]?.page)}
                            className={`${partButtonClass} flex w-full items-center justify-center gap-2 border-border bg-transparent text-dark`}
                          />
                        </div>
                      )}
                      {editing !== kind && (
                        <div className="flex gap-3 border-t border-border px-4 py-3">
                          {kind !== 'calculator' && part.card ? (
                            <div className="flex shrink-0">
                              <button
                                type="button"
                                className={`${splitLeftClass} ${cursor} border-danger-border bg-danger-bg text-danger-fg`}
                                aria-label={`Discard ${SHORT[kind]}`}
                                disabled={locked}
                                onClick={() => discard([kind])}
                              >
                                <BinIcon />
                              </button>
                              <button
                                type="button"
                                className={`${splitRightClass} ${cursor} border-border bg-transparent text-dark`}
                                aria-label={`Edit ${SHORT[kind]}`}
                                disabled={locked}
                                onClick={() => leave(() => startEdit(kind))}
                              >
                                <PencilIcon />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className={`${partButtonClass} ${cursor} border-danger-border bg-danger-bg text-danger-fg`}
                              aria-label={`Discard ${SHORT[kind]}`}
                              disabled={locked}
                              onClick={() => discard([kind])}
                            >
                              {kind === 'calculator' ? 'Discard' : `Discard ${SHORT[kind]}`}
                            </button>
                          )}
                          {part.status === 'draft' && blocked(part) && (
                            <p className="min-w-0 flex-1 self-center text-[14px] leading-5 text-text2">
                              Can’t be approved yet: it would drop the Choose Kingdom cards button.
                            </p>
                          )}
                          {part.status === 'draft' && part.card !== null && !blocked(part) && (
                            <button
                              type="button"
                              className={`${partButtonClass} ${cursor} min-w-0 flex-1 border-blue-fill bg-blue-fill text-on-fill`}
                              aria-label={`Approve ${SHORT[kind]}`}
                              disabled={locked}
                              onClick={() => void settle([kind], true)}
                            >
                              Approve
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
        </RulePieces>
      </SheetFrame>
      {dialog}
    </>
  );
}
