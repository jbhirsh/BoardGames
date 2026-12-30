import { useId, useState, type ReactNode } from 'react';
import { discardCard, saveCard, type OwnerCard } from '../client/gameCardsApi';
import {
  seatsOf,
  type CalculatorJson,
  type CardKind,
  type HowtoJson,
  type ScoringJson,
  type SetupCardJson,
} from '../data/gameCards';
import { cardKeyOf } from '../data/sheetPads';
import { lacksKingdom } from '../data/kingdomLine';
import { scorePadFor } from '../data/scoreCalculators';
import { useConfirm } from './ConfirmSheet';
import { addRow, cardOf, factsOf, isChanged, rowsOf, type EditKind, type Facts, type Row } from '../utils/cardEdit';
import { PART_NAMES } from '../utils/cardsRow';
import SheetFrame from './SheetFrame';
import Notice from './Notice';
import LineEditor from './LineEditor';
import RulePieces from './RulePieces';
import { SetupFactsEditor } from './SetupFacts';
import { CalculatorBody, HowtoBody, ScoringBody, SetupBody, type NotesOf } from './ReviewCardBodies';
import { PartSection, SheetFooter } from './ReviewCardPart';
import { must } from '../../shared/must.ts';

const EDITABLE = ['setup', 'scoring', 'howto'] as const;
const PARTS: readonly CardKind[] = ['setup', 'scoring', 'calculator', 'howto'];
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
          <SheetFooter
            editing={editing !== null}
            cursor={cursor}
            locked={locked}
            saveable={changed.length > 0}
            onCancel={() => leave(stopEdit)}
            onSave={() => void saveEdits()}
            discardable={cards.length > 0}
            onDiscardAll={() => discard(cards.map((c) => c.kind))}
            approvable={drafts.length > 0}
            onApproveAll={() =>
              void settle(
                drafts.map((c) => c.kind),
                true,
              )
            }
          />
        }
      >
        {error && <Notice tone="error">{error}</Notice>}
        {status && <Notice tone="info">{status}</Notice>}
        <RulePieces slug={gameId} part={partSlug} shown>
          <div className="shrink-0 divide-y divide-border overflow-hidden rounded-panel border border-border bg-surface">
            {PARTS.map((kind) => {
              const part = byKind.get(kind);
              return (
                <PartSection
                  key={kind}
                  kind={kind}
                  part={part}
                  left={unsourced.filter((u) => u.kind === kind)}
                  panel={`${id}-${kind}`}
                  name={name}
                  reaches={reaches(kind)}
                  unfolded={open === kind && part !== undefined}
                  editing={editing === kind}
                  locked={locked}
                  cursor={cursor}
                  drafting={generating && drafting.includes(kind)}
                  blocked={part !== undefined && blocked(part)}
                  // Folding the part being edited ends the edit, asking first where lines were changed.
                  onOpen={(next) => {
                    if (next !== null || editing !== kind) return setOpen(next);
                    leave(() => {
                      stopEdit();
                      setOpen(null);
                    });
                  }}
                  onGenerate={() => onGenerate(kind)}
                  onRegenerate={() => regenerate(kind)}
                  onDiscard={() => discard([kind])}
                  onApprove={() => void settle([kind], true)}
                  onEdit={() => leave(() => startEdit(kind as EditKind))}
                >
                  {part && body(kind, part)}
                </PartSection>
              );
            })}
          </div>
        </RulePieces>
      </SheetFrame>
      {dialog}
    </>
  );
}
