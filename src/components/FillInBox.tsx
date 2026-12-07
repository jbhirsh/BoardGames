import { useEffect, useRef, useState } from 'react';
import type { Game } from '../data/types';
import { focusTarget } from '../client/focus';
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
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import ToolIdeasSheet from './ToolIdeasSheet';
import ExternalLink from './ExternalLink';
import Notice from './Notice';
import RulebookReviewPanel from './RulebookReviewPanel';
import WriteUpSheet from './WriteUpSheet';
import { ListIcon } from './Icons';
import {
  fillInActionsClass,
  fillInBoxClass,
  fillInButtonClass,
  fillInFoldedClass,
  fillInIconClass,
  fillInNameClass,
  fillInQuietButtonClass,
  fillInIdeasButtonClass,
  fillInResultClass,
  fillInRowClass,
  fillInStateClass,
  fillInTextClass,
  fillInWaitingClass,
} from './writeUpClasses';

/** What the box knows of a run it couldn't read: none, so Fill in is offered. */
const NO_RUN: FillInRun = { available: true, state: 'none', jobs: [], url: null };
/** A deployment that can't reach GitHub: no run, and none can start. */
const OFF_SITE: FillInRun = { available: false, state: 'none', jobs: [], url: null };
const ONLY_LIVE = 'Searching and checking run only on the live site';

/** Where the game's write-up stands, as the box shows it. */
type State =
  | { kind: 'checking' }
  | { kind: 'none' }
  | { kind: 'drafting' }
  | { kind: 'waiting'; draft: DraftSection[] }
  | { kind: 'published' };

/**
 * The owner's Fill in box (#391) on a collection game, under the pencil and
 * bin (CollectionAdminControls) on the card, the open list row and the
 * phone's line alike; nothing for anyone else. It has one row, the
 * write-up's, which shows where the game stands and what to do:
 *   - no write-up and no run: Fill in, which starts the run that drafts one
 *     on GitHub (api/_resolvers/fillIn.ts) and, beside it, Draft now, which
 *     has Claude draft one on the spot from the game's rulebook and
 *     description and opens it in the sheet (WriteUpSheet);
 *   - a run going: "Filling in…", which the owner sees when they open the
 *     game (nothing polls: the run is read once, as the draft is);
 *   - a run that ended: its result lines as its jobs wrote them ("Drafted: 3
 *     sections, 2 to check · Suggested: 2 tools") above the draft it left, or,
 *     if it failed, the reason in words (the first job that failed's) in a
 *     Notice, with Fill in to start another; the tools line also goes to the
 *     sheet, for its ideas to say why there are none;
 *   - a deployment that can't reach GitHub (a preview): "Searching and
 *     checking run only on the live site", with Draft now alone;
 *   - drafting: what it is doing, while it does;
 *   - a draft waiting: Review the draft, which opens it;
 *   - a refusal (no rulebook or description, the spend cap reached, the
 *     model refusing or taking too long, GitHub not starting the run): the
 *     API's own words, in a Notice, with the buttons to try again.
 * A game with a write-up has nothing here to do, so the box isn't shown;
 * once the owner publishes one it folds to one line. Its draft and its run
 * are read when the owner first opens the game (`open`: the card's More, the
 * row's or the line's details), not as the page loads, which would ask once
 * for every game with no write-up; while the game is closed the box shows
 * nothing, so a closed card, row or line looks as it does without it. Only a
 * game with no write-up can have a draft: a draft is made from here, and
 * publishing deletes it. When the sheet closes, or Fill in starts, and the
 * button that was pressed is gone (Draft now becomes Review the draft; a
 * Publish or a Discard changes the row; Fill in becomes "Filling in…"), focus
 * goes to the box's name (data-focus-target "fill-in").
 */
interface Props {
  game: Game;
  /** Whether the game is open where the box sits: its card's More, or its row's or line's details. */
  open: boolean;
  /** Its margin, where it sits. */
  className?: string;
}

export default function FillInBox({ game, open, className = '' }: Props) {
  const { admin } = useAuth();
  if (!admin) return null;
  return <Box game={game} open={open} className={className} />;
}

function Box({ game, open, className }: Required<Props>) {
  const { reload } = useGames();
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>({ kind: 'checking' });
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  // The tool ideas' own sheet, for a run that left no draft waiting.
  const [ideasOpen, setIdeasOpen] = useState(false);
  // The game's latest run, once read; none until then.
  const [run, setRun] = useState<FillInRun | null>(null);
  const [starting, setStarting] = useState(false);
  // The rulebook the latest run found and previewed, once read: undefined until then, null when none waits.
  const [review, setReview] = useState<RulebookReview | null | undefined>(undefined);
  const [settling, setSettling] = useState(false);
  // Set as the sheet closes, or Fill in starts, until the box has seen where focus went.
  const handBack = useRef(false);
  const afterStart = useRef(false);
  const shown = game.detail.length === 0 || state.kind === 'published';

  // Each time the game is opened the run and the draft are read again: a run
  // started or ended since is shown as it is, not as it was on the last open.
  // A draft already waiting stays (it only goes by this box's own Publish or
  // Discard), as does one being written.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setRun(null);
      setReview(undefined);
      setError(null);
      setState((now) => (now.kind === 'none' ? { kind: 'checking' } : now));
    }
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!shown || !open || state.kind !== 'checking') return;
    const abort = new AbortController();
    void loadDraft(game.slug, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setState(result.data ? { kind: 'waiting', draft: result.data } : { kind: 'none' });
      else {
        setState({ kind: 'none' });
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [game.slug, shown, open, state.kind]);

  useEffect(() => {
    if (!shown || !open || run !== null) return;
    const abort = new AbortController();
    void loadRun(game.slug, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setRun(result.data);
      else {
        // Unknown is not unavailable: Fill in stays offered, and its own answer says more.
        setRun(NO_RUN);
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [game.slug, shown, open, run]);

  // A run that previewed a rulebook left it for review (and the box shows it
  // under the rulebook row); read once the run is known to have ended so.
  const previewed = run?.state === 'succeeded' && run.jobs.some((j) => j.name === 'preview' && j.state === 'succeeded');
  useEffect(() => {
    if (!shown || !open || !previewed || game.rules !== undefined || review !== undefined) return;
    const abort = new AbortController();
    void loadReview(game.slug, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setReview(result.data);
      else {
        setReview(null);
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [game.slug, game.rules, shown, open, previewed, review]);

  // Once Fill in has started the run and its button, which had focus, is
  // gone, the box's name takes focus.
  // The ref is set here, once the render showing the start has committed,
  // never in the click's handler: a pending effect of an earlier commit
  // (the run loading, say) runs ahead of that render, finds the ref set
  // and the start not yet showing, and uses it up while the button still
  // has focus, so focus was never handed over.
  useEffect(() => {
    if (starting || settling) {
      afterStart.current = true;
      return;
    }
    if (!afterStart.current) return;
    afterStart.current = false;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (lost && ref.current) focusTarget(ref.current, 'fill-in');
  }, [starting, settling, run]);

  // Once the sheet has closed and given focus back to what opened it: when
  // that is gone (Draft now became Review the draft; a Publish or a Discard
  // changed the row), focus would be lost, so the box's name takes it.
  useEffect(() => {
    if (reviewing || !handBack.current) return;
    handBack.current = false;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (lost && ref.current) focusTarget(ref.current, 'fill-in');
  }, [reviewing]);

  if (!shown) return null;

  // A closed card, row or line shows nothing of it, so it looks as it did before.
  if (!open) return null;

  const draftNow = async () => {
    setState({ kind: 'drafting' });
    setError(null);
    const result = await draftWriteUp(game.slug);
    if (result.ok) {
      setState({ kind: 'waiting', draft: result.data });
      setReviewing(true);
    } else {
      setState({ kind: 'none' });
      setError(result.error);
    }
  };

  const fillIn = async () => {
    setStarting(true);
    setError(null);
    const result = await startRun(game.slug);
    if (result.ok) {
      setRun(result.data);
      // A new search replaces what was found: the old review (and its hash) is read again when this run ends.
      setReview(undefined);
    } else if (result.code === 'NOT_AVAILABLE') setRun(OFF_SITE);
    else setError(result.error);
    setStarting(false);
  };

  // Approve or Turn down: the run that settles the review starts, and the review is gone.
  const settle = async (decide: typeof approveRulebook, hash: string) => {
    setSettling(true);
    setError(null);
    const result = await decide(game.slug, hash);
    if (result.ok) {
      setRun(result.data);
      setReview(null);
    } else {
      setError(result.error);
      // The review it named is gone (a newer search replaced it): read what is there now.
      if (result.code === 'REVIEW_GONE') setReview(undefined);
    }
    setSettling(false);
  };

  const closed = (next: State) => {
    handBack.current = true;
    setReviewing(false);
    setState(next);
  };

  if (state.kind === 'published') {
    return (
      <div ref={ref} role="region" aria-label="Fill in this game" className={className}>
        <p className={fillInFoldedClass} tabIndex={-1} data-focus-target="fill-in">
          Filled in: write-up published.
        </p>
      </div>
    );
  }

  const going = starting || run?.state === 'running';
  const job = run?.jobs.find((j) => j.name === 'write-up');
  const toolsJob = run?.jobs.find((j) => j.name === 'tools');
  // The first job that failed says why; a run that failed without one of its jobs saying has no words.
  const failedJob = run?.jobs.find((j) => j.state === 'failed');
  const found = run?.jobs.find((j) => j.name === 'find');
  const waitingOnRulebook = review != null && !going;
  // The rulebook row: shown while the game has none, or one is waiting to be approved.
  const rulebookRow = game.rules === undefined || waitingOnRulebook;
  let rulebookStatus = 'No rulebook yet: Rules searches the web';
  if (waitingOnRulebook) rulebookStatus = 'A rulebook is waiting for your approval';
  else if (going) rulebookStatus = 'Looking for it…';
  else if (found?.summary && run?.state !== 'none') rulebookStatus = found.summary;
  const noDraft = state.kind === 'none' || state.kind === 'drafting';
  const canFillIn = noDraft && run !== null && run.available && !going;
  const busy = state.kind === 'drafting' || starting;
  const failure = run?.state === 'failed' && !going;
  // What the last run's job wrote, shown above the draft it left; one with no draft left (discarded) says nothing.
  const succeeded = !going && run?.state === 'succeeded' && state.kind === 'waiting';
  const result = succeeded ? [job?.summary, toolsJob?.summary].filter(Boolean).join(' · ') || null : null;

  // With no draft waiting the tools line is a button: the ideas have no sheet of the draft's to sit in.
  const ideasLine =
    !going && run?.state === 'succeeded' && state.kind !== 'waiting' ? (toolsJob?.summary ?? null) : null;

  let status = 'None yet';
  if (state.kind === 'drafting') status = 'Writing a draft from the rulebook and the description…';
  else if (going) status = 'Filling in…';
  else if (state.kind === 'checking' || run === null) status = 'Checking for a draft…';
  else if (state.kind === 'waiting') status = 'A draft is waiting for you';

  return (
    <div ref={ref} role="region" aria-label="Fill in this game" className={`${fillInBoxClass} ${className}`}>
      {rulebookRow && (
        <div className={fillInRowClass}>
          <span className={fillInIconClass} aria-hidden="true">
            <ListIcon />
          </span>
          <div className={fillInTextClass}>
            <h4 className={fillInNameClass}>Rulebook</h4>
            <span className={`${fillInStateClass} ${waitingOnRulebook ? fillInWaitingClass : ''}`}>
              {rulebookStatus}
            </span>
          </div>
        </div>
      )}
      {waitingOnRulebook && review && (
        <RulebookReviewPanel
          review={review}
          name={game.name}
          busy={settling}
          onApprove={() => void settle(approveRulebook, review.hash)}
          onTurnDown={() => void settle(turnDownRulebook, review.hash)}
        />
      )}
      <div className={fillInRowClass}>
        <span className={fillInIconClass} aria-hidden="true">
          <ListIcon />
        </span>
        <div className={fillInTextClass}>
          <h4 className={fillInNameClass} tabIndex={-1} data-focus-target="fill-in">
            Write-up
          </h4>
          <span
            className={`${fillInStateClass} ${state.kind === 'waiting' && !going ? fillInWaitingClass : ''}`}
            role="status"
          >
            {status}
          </span>
          {result && <span className={fillInResultClass}>{result}</span>}
          {ideasLine && (
            <button
              type="button"
              className={fillInIdeasButtonClass}
              aria-haspopup="dialog"
              onClick={() => setIdeasOpen(true)}
            >
              {ideasLine}
            </button>
          )}
        </div>
        {(noDraft || state.kind === 'waiting') && (
          <span className={fillInActionsClass}>
            {canFillIn || starting ? (
              <button type="button" className={fillInButtonClass} disabled={busy} onClick={() => void fillIn()}>
                Fill in
              </button>
            ) : null}
            {noDraft && (
              <button
                type="button"
                className={canFillIn || starting ? fillInQuietButtonClass : fillInButtonClass}
                disabled={busy}
                onClick={() => void draftNow()}
              >
                Draft now
              </button>
            )}
            {state.kind === 'waiting' && (
              <button
                type="button"
                className={fillInButtonClass}
                aria-haspopup="dialog"
                onClick={() => setReviewing(true)}
              >
                Review the draft
              </button>
            )}
          </span>
        )}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {failure && (
        <Notice tone="error">
          {failedJob?.summary ?? 'The last run failed before it said why.'}
          {run.url && (
            <>
              {' '}
              <ExternalLink href={run.url} className="font-semibold underline">
                See the run on GitHub
              </ExternalLink>
            </>
          )}
        </Notice>
      )}
      {noDraft && run?.available === false && <Notice tone="info">{ONLY_LIVE}</Notice>}
      {ideasOpen && (
        <ToolIdeasSheet
          gameId={game.slug}
          name={game.name}
          note={toolsJob?.summary ?? null}
          onClose={() => setIdeasOpen(false)}
        />
      )}
      {reviewing && state.kind === 'waiting' && (
        <WriteUpSheet
          gameId={game.slug}
          name={game.name}
          img={game.img}
          draft={state.draft}
          toolsNote={toolsJob?.summary ?? null}
          onPublished={() => {
            closed({ kind: 'published' });
            reload();
          }}
          onRedrafted={(draft) => setState({ kind: 'waiting', draft })}
          onDiscarded={() => closed({ kind: 'none' })}
          onClose={() => closed(state)}
        />
      )}
    </div>
  );
}
