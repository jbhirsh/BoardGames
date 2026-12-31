import { useEffect, useState, type ReactNode } from 'react';
import { approveRulebook, turnDownRulebook, type FillInRun, type RulebookReview } from '../client/fillInApi';
import { useRulebookRun } from '../hooks/useRulebookRun';
import { findAwards, type FoundAward } from '../client/adminApi';
import { loadIdeas } from '../client/toolIdeasApi';
import { draftWriteUp, loadDraft, type DraftSection } from '../client/writeUpApi';
import { awardsSummary, type OwnAward } from '../utils/awards';
import type { EditTarget } from '../utils/editTarget';
import AwardsSheet from './AwardsSheet';
import Notice from './Notice';
import RowNotices from './RowNotices';
import PickerSheet from './PickerSheet';
import RulebookReviewPanel from './RulebookReviewPanel';
import RulebookViewPanel from './RulebookViewPanel';
import { useIsPhone } from '../hooks/useIsPhone';
import SheetFrame from './SheetFrame';
import ToolIdeas from './ToolIdeas';
import WriteUpSheet from './WriteUpSheet';
import { tapTargetClass } from './sharedClasses';
import {
  bigSpinner,
  check,
  docIcon,
  labelClass,
  openRowClass,
  pillClass,
  rowClass,
  sparkle,
  stateClass,
  wayInClass,
} from './editRowParts';

const iconClass = 'size-5 flex-none text-text3';
const bookIcon = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={iconClass}>
    <path
      d="M6 3h12v18H6zM6 17h12M9 7h6"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
const magnifier = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-4">
    <circle cx="11" cy="11" r="6" stroke="currentColor" strokeWidth="1.6" />
    <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/**
 * The Descriptions row (#516, replacing #456's): write-up status; Generate
 * writes long and one-line on tap. The line goes to `onShort` (unsaved);
 * the long opens in WriteUpSheet, as does the row. Read on open.
 */
export function DescriptionsRow({
  target,
  onPublished,
  onShort,
}: {
  target: EditTarget;
  onPublished: () => void;
  onShort: (line: string) => void;
}) {
  const [draft, setDraft] = useState<DraftSection[] | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [published, setPublished] = useState(target.hasWriteUp);
  // The published sections the row opens: the game's, until the owner publishes new ones here.
  const [writeUp, setWriteUp] = useState<DraftSection[]>(() =>
    target.writeUp.map((s) => ({ ...s, unsourced: [], tooLong: [] })),
  );
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    void loadDraft(target.id, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setDraft(result.data);
      else setError(result.error);
    });
    return () => abort.abort();
  }, [target.id]);

  const run = async () => {
    setDrafting(true);
    setError(null);
    setNote(null);
    const result = await draftWriteUp(target.id);
    setDrafting(false);
    if (!result.ok) return setError(result.error);
    setDraft(result.data.sections);
    if (result.data.short) onShort(result.data.short);
    else if (result.data.shortNote) setNote(`${result.data.shortNote}, so the short description is as it was`);
    setReviewing(true);
  };

  // What opens: the waiting draft, else the published write-up (the sheet edits and publishes it again).
  const opens = draft ?? (published && writeUp.length > 0 ? writeUp : null);
  const openLong: { name: string; onClick: () => void } | null =
    opens && !drafting
      ? { name: `Open the long description for ${target.name}`, onClick: () => setReviewing(true) }
      : null;
  let state: ReactNode = 'Not written';
  if (drafting) state = 'Drafting…';
  else if (draft) state = 'Draft ready';
  else if (published) state = <>{check}Written</>;
  return (
    <>
      <div
        role="presentation"
        className={`${rowClass}${openLong ? `${openRowClass}` : ''}`}
        onClick={openLong?.onClick}
      >
        {docIcon}
        {openLong ? (
          <button
            type="button"
            className={wayInClass}
            aria-haspopup="dialog"
            onClick={(e) => {
              e.stopPropagation();
              openLong.onClick();
            }}
          >
            <span className={labelClass}>Descriptions</span>
            <span className={stateClass} role="status">
              {state}
            </span>
            <span className="sr-only">{`, ${openLong.name}`}</span>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <span className={labelClass}>Descriptions</span>
            <span className={stateClass} role="status">
              {state}
            </span>
          </div>
        )}
        {drafting ? (
          // aria-disabled, not removed: a removed button drops focus, leaving the review nowhere to return.
          <button
            type="button"
            className={`flex size-8 flex-none cursor-wait items-center justify-center text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
            aria-disabled="true"
            aria-label="Generating"
          >
            {bigSpinner}
          </button>
        ) : (
          <button
            type="button"
            className={pillClass}
            onClick={(e) => {
              e.stopPropagation();
              void run();
            }}
          >
            {sparkle}
            {draft || published ? 'Regenerate' : 'Generate'}
          </button>
        )}
      </div>
      <RowNotices note={note} error={error} />
      {reviewing && opens && (
        <WriteUpSheet
          gameId={target.id}
          name={target.name}
          img={target.img}
          draft={opens}
          published={draft === null}
          onPublished={(sections) => {
            setDraft(null);
            setWriteUp(sections);
            setPublished(true);
            setReviewing(false);
            onPublished();
          }}
          onRedrafted={setDraft}
          onDiscarded={() => {
            setDraft(null);
            setReviewing(false);
          }}
          onClose={() => setReviewing(false)}
        />
      )}
    </>
  );
}

/** What the Rulebook row's line says. */
function rulebookState({
  run,
  review,
  going,
  approved,
  target,
  size,
}: {
  run: FillInRun | null;
  review: RulebookReview | null | undefined;
  going: boolean;
  approved: boolean;
  target: EditTarget;
  size: string;
}): ReactNode {
  const publish = publishOf(run, approved);
  const refused = publish?.state === 'failed';
  if (going) return approved ? 'Publishing…' : <span className="sr-only">Searching…</span>;
  if (publish?.state === 'succeeded' || (target.rules && !refused && !review))
    return (
      <>
        {check}On the site{size}
      </>
    );
  if (refused) return 'Not published';
  if (review) return 'Found one';
  return target.rules ? 'None' : searchEnd(run);
}

/** What a search with nothing to review came to. */
function searchEnd(run: FillInRun | null): string {
  if (run?.state === 'succeeded') return 'Nothing found';
  if (run?.state !== 'failed') return 'None';
  // Why a search failed, in the job's own words, when it left any.
  const why = run.jobs.find((j) => j.state === 'failed')?.summary;
  return why ? `Search failed: ${why}` : 'Search failed';
}

/** How Approve's publish ended. One the site killed part way has no publish job: only the failure. */
const publishOf = (run: FillInRun | null, approved: boolean) =>
  run?.jobs.find((j) => j.name === 'publish') ?? (approved ? run?.jobs.find((j) => j.state === 'failed') : undefined);

function RulebookAction({
  run,
  review,
  going,
  onSite,
  found,
  onReview,
  onFind,
}: {
  run: FillInRun | null;
  review: RulebookReview | null | undefined;
  going: boolean;
  onSite: boolean;
  /** Whether the game has a rulebook already. */
  found: boolean;
  onReview: () => void;
  onFind: () => void;
}) {
  if (going) return <span className="flex size-8 flex-none items-center justify-center text-blue">{bigSpinner}</span>;
  if (!review && onSite) return null;
  return (
    <button
      type="button"
      className={pillClass}
      aria-haspopup={review ? 'dialog' : undefined}
      disabled={!review && (run === null || !run.available)}
      onClick={(e) => {
        e.stopPropagation();
        if (review) onReview();
        else onFind();
      }}
    >
      {!review && magnifier}
      {review ? 'Review' : found ? 'Find again' : 'Find'}
    </button>
  );
}

/**
 * The Rulebook row (#456): Find runs a web search on the site's function (~6¢); Approve publishes, Turn down closes.
 * Owner-initiated. Polls every RUN_LOOK_MS while running; shows size when present, and how a publish ended.
 */
export function RulebookRow({ target, onPublished }: { target: EditTarget; onPublished?: () => void }) {
  const { run, review, reviewing, setReviewing, busy, error, approved, going, find, settle } = useRulebookRun(
    target,
    onPublished,
  );
  const [viewing, setViewing] = useState(false);
  const isPhone = useIsPhone();

  const size = target.rulesBytes === undefined ? '' : ` · ${(target.rulesBytes / 1048576).toFixed(1)} MB`;
  const publish = publishOf(run, approved);
  const onSite = publish?.state === 'succeeded';
  const refused = publish?.state === 'failed';
  const rulesHref = target.rules;
  const openBook =
    rulesHref && !going
      ? {
          name: `Open the rulebook for ${target.name}`,
          href: rulesHref,
          // A phone reads the PDF itself; wider screens keep the sheet and turn its pages in a pop-up.
          open: isPhone ? () => void window.open(rulesHref, '_blank', 'noopener,noreferrer') : () => setViewing(true),
        }
      : null;
  // A found book waiting to be approved comes before the one on the site.
  const openRow = review && !going ? () => setReviewing(true) : openBook?.open;
  const state = rulebookState({ run, review, going, approved, target, size });
  return (
    <>
      <div role="presentation" className={`${rowClass}${openRow ? `${openRowClass}` : ''}`} onClick={openRow}>
        {bookIcon}
        {openBook ? (
          <a
            className={wayInClass}
            href={openBook.href}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              // A click meant for a new tab or window stays the browser's.
              if (isPhone || e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              openRow?.();
            }}
          >
            <span className={labelClass}>Rulebook</span>
            <span className={stateClass} role="status">
              {state}
            </span>
            <span className="sr-only">{`, ${openBook.name}`}</span>
          </a>
        ) : (
          <div className="min-w-0 flex-1">
            <span className={labelClass}>Rulebook</span>
            <span className={stateClass} role="status">
              {state}
            </span>
          </div>
        )}
        <RulebookAction
          run={run}
          review={review}
          going={going}
          onSite={onSite}
          found={Boolean(target.rules)}
          onReview={() => setReviewing(true)}
          onFind={() => void find()}
        />
      </div>
      {run?.available === false && (
        <div className="px-3 pb-3">
          <Notice tone="info">Searching runs only on the live site</Notice>
        </div>
      )}
      {(error || (refused && !going)) && (
        <div className="px-3 pb-3">
          <Notice tone="error">{error ?? publish?.summary}</Notice>
        </div>
      )}
      {viewing && openBook && (
        <PickerSheet title="Rulebook" done={false} onClose={() => setViewing(false)}>
          <RulebookViewPanel href={openBook.href} name={target.name} size={size.replace(' · ', '')} />
        </PickerSheet>
      )}
      {reviewing && review && (
        <PickerSheet title="Rulebook found" done={false} size="lg" onClose={() => setReviewing(false)}>
          <RulebookReviewPanel
            review={review}
            name={target.name}
            busy={busy}
            onApprove={() => void settle(approveRulebook, review.hash, true)}
            onTurnDown={() => void settle(turnDownRulebook, review.hash, false)}
          />
        </PickerSheet>
      )}
    </>
  );
}

const trophyIcon = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={iconClass}>
    <path
      d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3M12 14v4M8.5 20h7"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * The Awards row: honor count and Generate (web search, ~35¢, on tap only) for
 * ones BGG lacks. Its sheet lists owner and BGG honors; finds arrive ticked.
 * Save saves. Needs a saved BGG match.
 */
export function AwardsRow({
  target,
  own,
  onChange,
  matched,
  canGenerate,
  thisYear,
}: {
  target: EditTarget;
  /** The owner's awards as the sheet holds them (unsaved edits included). */
  own: readonly OwnAward[];
  onChange: (own: OwnAward[]) => void;
  /** Whether the game has a BoardGameGeek match (saved or just picked): awards are kept under its id. */
  matched: boolean;
  /** Generate searches the saved game, so save a picked match first. */
  canGenerate: boolean;
  thisYear: number;
}) {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<FoundAward[] | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // BoardGameGeek's honours, newest first, with the owner's edited list in place of the saved one.
  const bgg = target.awards.filter((a) => !a.own).sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  const all = [...bgg, ...own];

  const run = async () => {
    setGenerating(true);
    setError(null);
    const result = await findAwards(target.id);
    setGenerating(false);
    if (!result.ok) return setError(result.error);
    setFound(result.data);
    setOpen(true);
  };

  // Like Descriptions: Regenerate once the game has honours, Generate while it has none.
  const verb = all.length > 0 ? 'Regenerate' : 'Generate';
  const state: ReactNode = generating ? 'Looking…' : matched ? awardsSummary(all) : 'Match on BoardGameGeek first';
  return (
    <>
      <div
        role="presentation"
        className={`${rowClass}${matched ? `${openRowClass}` : ''}`}
        onClick={() => !generating && matched && setOpen(true)}
      >
        {trophyIcon}
        {/* Keyboard and screen reader entry: name and state are the button. */}
        <button
          type="button"
          className={`${wayInClass} disabled:cursor-default`}
          aria-haspopup="dialog"
          disabled={generating || !matched}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
        >
          <span className={labelClass}>Awards</span>
          <span className={stateClass} role="status">
            {state}
          </span>
          <span className="sr-only">{`, Open the awards for ${target.name}`}</span>
        </button>
        {generating ? (
          <button
            type="button"
            className={`flex size-8 flex-none cursor-wait items-center justify-center text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
            aria-disabled="true"
            aria-label="Generating"
          >
            {bigSpinner}
          </button>
        ) : (
          <button
            type="button"
            className={pillClass}
            aria-label={`${verb} awards`}
            disabled={!canGenerate}
            onClick={(e) => {
              e.stopPropagation();
              void run();
            }}
          >
            {sparkle}
            {verb}
          </button>
        )}
      </div>
      {error && (
        <div className="px-3 pb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {open && (
        <AwardsSheet
          name={target.name}
          own={own}
          bgg={bgg}
          found={found}
          thisYear={thisYear}
          onChange={onChange}
          onDismissFound={() => setFound(null)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const wrenchIcon = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={iconClass}>
    <path
      d="M14.5 6.5a4 4 0 0 0 4.9 4.9L20 12l-8 8a2.1 2.1 0 0 1-3-3l8-8-.5-.6a4 4 0 0 1-2.9-4.9z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * The Ideas for tools row: idea count, opening ToolIdeas to open in GitHub
 * or dismiss. Wishlist games lack score pads, so no row.
 */
export function ToolIdeasRow({ target }: { target: EditTarget }) {
  const [open, setOpen] = useState(false);
  // None until read; a failed read leaves it unknown and the sheet says why.
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    void loadIdeas(target.id, abort.signal).then((result) => {
      if (!abort.signal.aborted && result.ok) setCount(result.data.length);
    });
    return () => abort.abort();
  }, [target.id]);

  // A word-high blank until ideas are read, as reading isn't searching.
  const state = count === null ? '\u00A0' : count === 0 ? 'None yet' : `${count} ${count === 1 ? 'idea' : 'ideas'}`;
  return (
    <>
      <button
        type="button"
        className={`${rowClass} ${openRowClass}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {wrenchIcon}
        <span className="min-w-0 flex-1">
          <span className={labelClass}>Ideas for tools</span>
          <span className={stateClass} role="status">
            {state}
          </span>
          <span className="sr-only">{`, Open the tool ideas for ${target.name}`}</span>
        </span>
      </button>
      {open && (
        <SheetFrame title="Ideas for tools" onClose={() => setOpen(false)}>
          <ToolIdeas gameId={target.id} name={target.name} note={null} onCount={setCount} />
        </SheetFrame>
      )}
    </>
  );
}
