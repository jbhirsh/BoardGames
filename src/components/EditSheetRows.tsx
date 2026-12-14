import { useEffect, useState, type ReactNode } from 'react';
import {
  approveRulebook,
  loadReview,
  loadRun,
  startRun,
  turnDownRulebook,
  type FillInRun,
  type RulebookReview,
} from '../client/fillInApi';
import { findAwards, type FoundAward } from '../client/adminApi';
import { loadIdeas } from '../client/toolIdeasApi';
import { draftWriteUp, loadDraft, type DraftSection } from '../client/writeUpApi';
import { awardsSummary, type OwnAward } from '../utils/awards';
import type { EditTarget } from '../utils/editTarget';
import AwardsSheet from './AwardsSheet';
import Notice from './Notice';
import PickerSheet from './PickerSheet';
import RulebookReviewPanel from './RulebookReviewPanel';
import SheetFrame from './SheetFrame';
import ToolIdeas from './ToolIdeas';
import WriteUpSheet from './WriteUpSheet';
import { tapTargetClass } from './sharedClasses';

const bigSpinner = (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-6 animate-spin">
    <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
    <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** The small pill a row ends in (Draft, Find); 28px drawn, 44px to tap. */
const pillClass = `flex h-8 w-30 flex-none cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-transparent px-3 text-[14px] text-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-70 can-hover:hover:not-disabled:bg-bg3 ${tapTargetClass}`;
const rowClass = 'flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left';
// A row with something to open is tapped anywhere; its name and state are its keyboard and screen-reader way in, so no arrow is needed.
const openRowClass = 'cursor-pointer can-hover:hover:bg-bg3/50';
const wayInClass =
  'min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';
const labelClass = 'text-[14px] text-text';
const stateClass = 'block truncate text-[12px] text-text2';

const iconClass = 'size-5 flex-none text-text3';
const docIcon = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={iconClass}>
    <path
      d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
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
const sparkle = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-4">
    <path
      d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"
      stroke="currentColor"
      strokeWidth="1.6"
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

const check = (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="mr-1 inline size-3.5 text-ok-fg">
    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/**
 * The Descriptions row of the edit sheet (#516, which replaced #456's Long
 * description row): where the game's long write-up stands, and Generate,
 * which has Claude write the long description and the one-line one together
 * on the owner's tap, never on its own. The one-line description goes to
 * `onShort` (the sheet's Short description field, unsaved until Save); the
 * long one opens in WriteUpSheet, which publishes it or throws it away. The
 * row itself opens the long description (a draft, else the published one),
 * with no View button. Read once, when the sheet opens.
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
  const [writeUp, setWriteUp] = useState<DraftSection[]>(() => target.writeUp.map((s) => ({ ...s, unsourced: [] })));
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
            aria-label={openLong.name}
            onClick={(e) => {
              e.stopPropagation();
              openLong.onClick();
            }}
          >
            <span className={labelClass}>Descriptions</span>
            <span className={stateClass} role="status">
              {state}
            </span>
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
          // A button still, aria-disabled and not removed or disabled: a button that goes drops focus to the
          // page, so the review that opens when the draft arrives would hand focus back to nothing on close.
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
      {note && (
        <div className="px-3 pb-3">
          <Notice tone="info">{note}</Notice>
        </div>
      )}
      {error && (
        <div className="px-3 pb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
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

/** How long a running search waits before the sheet asks the site how it is getting on. */
const RUN_LOOK_MS = 10_000;

/** What the Find row knows of a run it couldn't read. */
const NO_RUN: FillInRun = { available: true, state: 'none', jobs: [], url: null };

/**
 * The Rulebook row of the edit sheet (#456): Find has Claude search the web
 * for the game's rulebook (a run on the site's own function, about 6¢), and what it found
 * opens as a review to Approve (which publishes it) or Turn down (which only
 * closes it). The owner's tap starts each; nothing runs on its own. Read when
 * the sheet opens, then again every RUN_LOOK_MS while a search is running. A game that has a rulebook shows its size.
 */
export function RulebookRow({ target }: { target: EditTarget }) {
  const [run, setRun] = useState<FillInRun | null>(null);
  const [review, setReview] = useState<RulebookReview | null | undefined>(undefined);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState(false);

  // The run is read when the sheet opens, and again every RUN_LOOK_MS while one is working.
  useEffect(() => {
    const abort = new AbortController();
    void loadRun(target.id, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setRun(result.data);
      else {
        setRun((was) => was ?? NO_RUN);
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [target.id]);

  // A run takes a few minutes and ends on the site's side, so while one is going the sheet asks again: it
  // shows the result when it lands, never a spinner that waits for the sheet to be reopened.
  const [looks, setLooks] = useState(0);
  const running = run?.state === 'running';
  useEffect(() => {
    if (!running) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      void loadRun(target.id, abort.signal).then((result) => {
        if (abort.signal.aborted) return;
        if (result.ok) setRun(result.data);
        setLooks((n) => n + 1);
      });
    }, RUN_LOOK_MS);
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [running, looks, target.id]);

  const previewed = run?.state === 'succeeded' && run.jobs.some((j) => j.name === 'preview' && j.state === 'succeeded');
  useEffect(() => {
    if (!previewed || review !== undefined) return;
    const abort = new AbortController();
    void loadReview(target.id, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setReview(result.data);
      else {
        setReview(null);
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [target.id, previewed, review]);

  const going = busy || run?.state === 'running';
  const find = async () => {
    setBusy(true);
    setError(null);
    const result = await startRun(target.id);
    setBusy(false);
    if (result.ok) {
      setRun(result.data);
      setReview(undefined);
    } else setError(result.error);
  };

  const settle = async (decide: typeof approveRulebook, hash: string, approved: boolean) => {
    setBusy(true);
    setError(null);
    const result = await decide(target.id, hash);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      if (result.code === 'REVIEW_GONE') setReview(undefined);
      return;
    }
    setRun(result.data);
    setReview(null);
    setReviewing(false);
    setPublished(approved);
  };

  const size = target.rulesBytes === undefined ? '' : ` · ${(target.rulesBytes / 1048576).toFixed(1)} MB`;
  // Why a search failed, in the job's own words, when it left any.
  const why = run?.state === 'failed' ? run.jobs.find((j) => j.state === 'failed')?.summary : null;
  const rulesHref = target.rules;
  const openBook =
    rulesHref && !going
      ? {
          name: `Open the rulebook for ${target.name}`,
          href: rulesHref,
          open: () => window.open(rulesHref, '_blank', 'noopener,noreferrer'),
        }
      : null;
  let state: ReactNode = 'None';
  if (published) state = 'Publishing…';
  else if (going) state = <span className="sr-only">Searching…</span>;
  else if (review) state = 'Found one';
  else if (run?.state === 'succeeded' && !target.rules) state = 'Nothing found';
  else if (run?.state === 'failed' && !target.rules) state = why ? `Search failed: ${why}` : 'Search failed';
  else if (target.rules)
    state = (
      <>
        {check}On the site{size}
      </>
    );
  return (
    <>
      <div role="presentation" className={`${rowClass}${openBook ? `${openRowClass}` : ''}`} onClick={openBook?.open}>
        {bookIcon}
        {openBook ? (
          <a
            className={wayInClass}
            href={openBook.href}
            target="_blank"
            rel="noreferrer"
            aria-label={openBook.name}
            onClick={(e) => e.stopPropagation()}
          >
            <span className={labelClass}>Rulebook</span>
            <span className={stateClass} role="status">
              {state}
            </span>
          </a>
        ) : (
          <div className="min-w-0 flex-1">
            <span className={labelClass}>Rulebook</span>
            <span className={stateClass} role="status">
              {state}
            </span>
          </div>
        )}
        {review && !going ? (
          <button
            type="button"
            className={pillClass}
            aria-haspopup="dialog"
            onClick={(e) => {
              e.stopPropagation();
              setReviewing(true);
            }}
          >
            Review
          </button>
        ) : going ? (
          <span className="flex size-8 flex-none items-center justify-center text-blue">{bigSpinner}</span>
        ) : (
          !published && (
            <button
              type="button"
              className={pillClass}
              disabled={run === null || !run.available}
              onClick={(e) => {
                e.stopPropagation();
                void find();
              }}
            >
              {magnifier}
              {target.rules ? 'Find again' : 'Find'}
            </button>
          )
        )}
      </div>
      {run?.available === false && (
        <div className="px-3 pb-3">
          <Notice tone="info">Searching runs only on the live site</Notice>
        </div>
      )}
      {error && (
        <div className="px-3 pb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {reviewing && review && (
        <PickerSheet title="Rulebook found" done={false} onClose={() => setReviewing(false)}>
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
 * The Awards row of the edit sheet: how many honours the game has, and Generate,
 * which has Claude (with web search, a few cents a tap) look for ones
 * BoardGameGeek lacks, on the owner's tap only. The row opens AwardsSheet, which
 * lists every honour: the owner's own (removable, and Add award) and
 * BoardGameGeek's (read-only). What Generate finds waits there, ticked, to add;
 * nothing is saved until the edit sheet's Save. Generate needs the game's
 * BoardGameGeek match saved first, as the search runs on the saved game.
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
  /** Whether Generate can run: it searches the saved game, so a match picked in this sheet has to be saved first. */
  canGenerate: boolean;
  thisYear: number;
}) {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<FoundAward[] | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // BoardGameGeek's honours, newest first, with the owner's edited list in place of the saved one.
  const bgg = (target.awards ?? []).filter((a) => !a.own).sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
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
        {/* The row's way in for a keyboard or a screen reader: its name and state are the button, so no arrow is needed. */}
        <button
          type="button"
          className="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default"
          aria-haspopup="dialog"
          aria-label={`Open the awards for ${target.name}`}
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
 * The Ideas for tools row of the edit sheet: how many tool ideas Claude has
 * suggested for the game (a score pad, a setup checklist, a round tracker),
 * and the whole row opens them in a sheet (ToolIdeas), where each is opened
 * in GitHub or dismissed. A wishlist game has none and no row: it has no
 * score pad, and the tool-ideas path refuses it.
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

  const state = count === null ? 'Looking…' : count === 0 ? 'None yet' : `${count} ${count === 1 ? 'idea' : 'ideas'}`;
  return (
    <>
      <button
        type="button"
        className={`${rowClass} ${openRowClass}`}
        aria-haspopup="dialog"
        aria-label={`Open the tool ideas for ${target.name}`}
        onClick={() => setOpen(true)}
      >
        {wrenchIcon}
        <span className="min-w-0 flex-1">
          <span className={labelClass}>Ideas for tools</span>
          <span className={stateClass} role="status">
            {state}
          </span>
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
