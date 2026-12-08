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
import { draftWriteUp, loadDraft, type DraftSection } from '../client/writeUpApi';
import type { EditTarget } from '../utils/editTarget';
import Notice from './Notice';
import PickerSheet from './PickerSheet';
import RulebookReviewPanel from './RulebookReviewPanel';
import WriteUpSheet from './WriteUpSheet';
import { tapTargetClass } from './sharedClasses';

const bigSpinner = (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-6 animate-spin">
    <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
    <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** The small pill a row ends in (Draft, Find); 28px drawn, 44px to tap. */
const pillClass = `flex h-8 flex-none cursor-pointer items-center gap-1.5 rounded-full border border-border bg-transparent px-3 text-[14px] text-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-70 can-hover:hover:not-disabled:bg-bg3 ${tapTargetClass}`;
const rowClass = 'flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left';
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
 * The Long description row of the edit sheet (#456): where the game's
 * write-up stands, and Draft, which has Claude write one from its rulebook
 * and description on the owner's tap, never on its own. A draft waiting, or
 * one just written, opens in WriteUpSheet, which publishes it or throws it
 * away. Read once, when the sheet opens.
 */
export function LongDescriptionRow({ target, onPublished }: { target: EditTarget; onPublished: () => void }) {
  const [draft, setDraft] = useState<DraftSection[] | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [published, setPublished] = useState(target.hasWriteUp);
  const [error, setError] = useState<string | null>(null);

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
    const result = await draftWriteUp(target.id);
    setDrafting(false);
    if (!result.ok) return setError(result.error);
    setDraft(result.data);
    setReviewing(true);
  };

  let state: ReactNode = 'Not written';
  if (drafting) state = 'Drafting…';
  else if (draft) state = 'Draft ready';
  else if (published) state = <>{check}Written</>;
  return (
    <>
      <div className={rowClass}>
        {docIcon}
        <div className="min-w-0 flex-1">
          <span className={labelClass}>Long description</span>
          <span className={stateClass} role="status">
            {state}
          </span>
        </div>
        {draft && !drafting ? (
          <button type="button" className={pillClass} aria-haspopup="dialog" onClick={() => setReviewing(true)}>
            Review
          </button>
        ) : drafting ? (
          // A button still, aria-disabled and not removed or disabled: a button that goes drops focus to the
          // page, so the review that opens when the draft arrives would hand focus back to nothing on close.
          <button
            type="button"
            className={`flex size-8 flex-none cursor-wait items-center justify-center text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
            aria-disabled="true"
            aria-label="Drafting"
          >
            {bigSpinner}
          </button>
        ) : (
          <button type="button" className={`${pillClass} pt-[1.5px] pr-3.5`} onClick={() => void run()}>
            {sparkle}
            {published ? 'Redraft' : 'Draft'}
          </button>
        )}
      </div>
      {error && (
        <div className="px-3 pb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {reviewing && draft && (
        <WriteUpSheet
          gameId={target.id}
          name={target.name}
          img={target.img}
          draft={draft}
          toolsNote={null}
          hasToolIdeas={target.place !== 'wanted'}
          onPublished={() => {
            setDraft(null);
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

/** What the Find row knows of a run it couldn't read. */
const NO_RUN: FillInRun = { available: true, state: 'none', jobs: [], url: null };

/**
 * The Rulebook row of the edit sheet (#456): Find has Claude search the web
 * for the game's rulebook (a run on GitHub, about 6¢), and what it found
 * opens as a review to Approve (which publishes it) or Turn down (which only
 * closes it). The owner's tap starts each; nothing runs on its own. Read once,
 * when the sheet opens. A game that has a rulebook shows its size.
 */
export function RulebookRow({ target }: { target: EditTarget }) {
  const [run, setRun] = useState<FillInRun | null>(null);
  const [review, setReview] = useState<RulebookReview | null | undefined>(undefined);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState(false);

  // The run is read when the sheet opens: nothing polls.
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
      <div className={rowClass}>
        {bookIcon}
        <div className="min-w-0 flex-1">
          <span className={labelClass}>Rulebook</span>
          <span className={stateClass} role="status">
            {state}
          </span>
        </div>
        {review && !going ? (
          <button type="button" className={pillClass} aria-haspopup="dialog" onClick={() => setReviewing(true)}>
            Review
          </button>
        ) : going ? (
          <span className="flex size-8 flex-none items-center justify-center text-blue">{bigSpinner}</span>
        ) : (
          !published && (
            <>
              {target.rules && (
                <a
                  className={pillClass}
                  href={target.rules}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`View the rulebook for ${target.name}`}
                >
                  View
                </a>
              )}
              <button
                type="button"
                className={`${pillClass} pr-3.5`}
                disabled={run === null || !run.available}
                onClick={() => void find()}
              >
                {magnifier}
                {target.rules ? 'Find again' : 'Find'}
              </button>
            </>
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
