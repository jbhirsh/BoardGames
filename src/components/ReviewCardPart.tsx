// One part of the review sheet (ReviewCardsSheet.tsx): its row, its preview or editor, and its buttons.
import type { ReactNode } from 'react';
import type { OwnerCard } from '../client/gameCardsApi';
import type { CardKind } from '../data/gameCards';
import { customOf, PART_NAMES, partStatus, type PartStatus } from '../utils/cardsRow';
import { customCalculatorIssueUrl } from '../utils/toolIdeaIssue';
import OpenIssueLink from './OpenIssueLink';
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
import Notice from './Notice';
import StatusLine from './StatusLine';
import { footButtonClass, partButtonClass, splitLeftClass, splitRightClass } from './reviewCardClasses';

const MARKS: Record<NonNullable<PartStatus['mark']>, ReactNode> = {
  check: statusCheck,
  alert: statusAlert,
  diamond: statusDiamond,
  dot: statusDot,
};

/** What the buttons of a part call it: "Approve rules". */
const SHORT: Record<CardKind, string> = {
  setup: 'setup',
  scoring: 'rules',
  calculator: 'calculator',
  howto: 'how to play',
};

type Unsourced = { kind: string; text: string; reason: string };

/** What a part's row says of it. */
function statusOf(kind: CardKind, part: OwnerCard | undefined, left: number, reaches: boolean): PartStatus {
  if (part?.status === 'approved' && part.card !== null && !reaches)
    return { tone: 'warn', mark: 'dot', text: 'Approved · not on the pad' };
  return partStatus(kind, part, left, new Set(part?.tooLong.map((l) => l.line)).size);
}

function PartRow({
  kind,
  part,
  status,
  panel,
  unfolded,
  locked,
  drafting,
  onOpen,
  onGenerate,
  onRegenerate,
}: {
  kind: CardKind;
  part: OwnerCard | undefined;
  status: PartStatus;
  panel: string;
  unfolded: boolean;
  locked: boolean;
  drafting: boolean;
  onOpen: (kind: CardKind | null) => void;
  onGenerate: () => void;
  onRegenerate: () => void;
}) {
  // A draft can be drafted again; an approved part is never replaced (discard it first).
  const regenerates = part?.status === 'draft' && part.card !== null;
  const drafts = drafting ? 'Drafting…' : 'Generate';
  return (
    // The row's own box: its buttons centre on this header, never on the part's open panel below.
    <div className="relative">
      <button
        type="button"
        aria-expanded={unfolded}
        aria-controls={panel}
        disabled={part === undefined}
        onClick={() => onOpen(unfolded ? null : kind)}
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
          <span aria-hidden="true" className={`${regenerates ? pillTightClass : pillBaseClass} invisible -ml-1`}>
            {sparkle}
            {regenerates ? 'Regenerate' : drafts}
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
            onClick={onRegenerate}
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
            onClick={onGenerate}
          >
            {sparkle}
            {drafts}
          </button>
        </span>
      )}
    </div>
  );
}

function PartButtons({
  kind,
  part,
  blocked,
  locked,
  cursor,
  onDiscard,
  onApprove,
  onEdit,
}: {
  kind: CardKind;
  part: OwnerCard;
  blocked: boolean;
  locked: boolean;
  cursor: string;
  onDiscard: () => void;
  onApprove: () => void;
  onEdit: () => void;
}) {
  const draft = part.status === 'draft';
  return (
    <div className="flex gap-3 border-t border-border px-4 py-3">
      {kind !== 'calculator' && part.card ? (
        <div className="flex shrink-0">
          <button
            type="button"
            className={`${splitLeftClass} ${cursor} border-danger-border bg-danger-bg text-danger-fg`}
            aria-label={`Discard ${SHORT[kind]}`}
            disabled={locked}
            onClick={onDiscard}
          >
            <BinIcon />
          </button>
          <button
            type="button"
            className={`${splitRightClass} ${cursor} border-border bg-transparent text-dark`}
            aria-label={`Edit ${SHORT[kind]}`}
            disabled={locked}
            onClick={onEdit}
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
          onClick={onDiscard}
        >
          {kind === 'calculator' ? 'Discard' : `Discard ${SHORT[kind]}`}
        </button>
      )}
      {draft && blocked && (
        <p className="min-w-0 flex-1 self-center text-[14px] leading-5 text-text2">
          Can’t be approved yet: it would drop the Choose Kingdom cards button.
        </p>
      )}
      {draft && part.card !== null && !blocked && (
        <button
          type="button"
          className={`${partButtonClass} ${cursor} min-w-0 flex-1 border-blue-fill bg-blue-fill text-on-fill`}
          aria-label={`Approve ${SHORT[kind]}`}
          disabled={locked}
          onClick={onApprove}
        >
          Approve
        </button>
      )}
    </div>
  );
}

export function PartSection({
  kind,
  part,
  left,
  panel,
  name,
  reaches,
  unfolded,
  editing,
  locked,
  cursor,
  drafting,
  blocked,
  onOpen,
  onGenerate,
  onRegenerate,
  onDiscard,
  onApprove,
  onEdit,
  children,
}: {
  kind: CardKind;
  part: OwnerCard | undefined;
  /** The lines left out, their quotes not found on their pages. */
  left: readonly Unsourced[];
  panel: string;
  name: string;
  /** Whether the pad shows this part once approved. */
  reaches: boolean;
  unfolded: boolean;
  editing: boolean;
  locked: boolean;
  cursor: string;
  drafting: boolean;
  /** Can't be approved: it would drop the Choose Kingdom cards button. */
  blocked: boolean;
  onOpen: (kind: CardKind | null) => void;
  onGenerate: () => void;
  onRegenerate: () => void;
  onDiscard: () => void;
  onApprove: () => void;
  onEdit: () => void;
  children: ReactNode;
}) {
  const custom = part ? customOf([part]) : null;
  return (
    <section aria-label={PART_NAMES[kind]}>
      <PartRow
        kind={kind}
        part={part}
        status={statusOf(kind, part, left.length, reaches)}
        panel={panel}
        unfolded={unfolded}
        locked={locked}
        drafting={drafting}
        onOpen={onOpen}
        onGenerate={onGenerate}
        onRegenerate={onRegenerate}
      />
      {part && (
        <div id={panel} hidden={!unfolded}>
          {children}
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
          {!editing && (
            <PartButtons
              kind={kind}
              part={part}
              blocked={blocked}
              locked={locked}
              cursor={cursor}
              onDiscard={onDiscard}
              onApprove={onApprove}
              onEdit={onEdit}
            />
          )}
        </div>
      )}
    </section>
  );
}

export function SheetFooter({
  editing,
  cursor,
  locked,
  saveable,
  onCancel,
  onSave,
  discardable,
  onDiscardAll,
  approvable,
  onApproveAll,
}: {
  editing: boolean;
  cursor: string;
  locked: boolean;
  saveable: boolean;
  onCancel: () => void;
  onSave: () => void;
  discardable: boolean;
  onDiscardAll: () => void;
  approvable: boolean;
  onApproveAll: () => void;
}) {
  const quiet = editing ? 'border-border bg-transparent text-dark' : 'border-danger-border bg-danger-bg text-danger-fg';
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={`${footButtonClass} ${cursor} ${quiet}`}
        disabled={locked || (!editing && !discardable)}
        onClick={editing ? onCancel : onDiscardAll}
      >
        {editing ? 'Cancel' : 'Discard all'}
      </button>
      <button
        type="button"
        className={`${footButtonClass} ${cursor} border-blue-fill bg-blue-fill text-on-fill`}
        disabled={locked || !(editing ? saveable : approvable)}
        onClick={editing ? onSave : onApproveAll}
      >
        {editing ? 'Save' : 'Approve all'}
      </button>
    </div>
  );
}
