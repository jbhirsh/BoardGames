import { useEffect, useRef, useState } from 'react';
import type { Game } from '../data/types';
import { focusTarget } from '../client/focus';
import { draftWriteUp, loadDraft, type DraftSection } from '../client/writeUpApi';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import Notice from './Notice';
import WriteUpSheet from './WriteUpSheet';
import { ListIcon } from './Icons';
import {
  fillInBoxClass,
  fillInButtonClass,
  fillInFoldedClass,
  fillInIconClass,
  fillInNameClass,
  fillInRowClass,
  fillInStateClass,
  fillInTextClass,
  fillInWaitingClass,
} from './writeUpClasses';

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
 * phone's line alike; nothing for anyone else. This PR's box has one row,
 * the write-up's:
 *   - no write-up: Draft now, which has Claude draft one from the game's
 *     rulebook and description and opens it in the sheet (WriteUpSheet);
 *   - drafting: what it is doing, while it does;
 *   - a draft waiting: Review the draft, which opens it;
 *   - a refusal (no rulebook or description, the spend cap reached, the
 *     model refusing or taking too long): the API's own words, in a Notice,
 *     with Draft now to try again.
 * A game with a write-up has nothing here to do, so the box isn't shown;
 * once the owner publishes one it folds to one line. Its draft is read when
 * the owner first opens the game (`open`: the card's More, the row's or the
 * line's details), not as the page loads, which would ask once for every
 * game with no write-up; while the game is closed the box shows nothing, so
 * a closed card, row or line looks as it does without it. Only a game with
 * no write-up can have a draft: a draft is made
 * from here, and publishing deletes it. When the sheet closes and
 * the button that opened it is gone (Draft now becomes Review the draft; a
 * Publish or a Discard changes the row), focus goes to the box's name
 * (data-focus-target "fill-in").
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
  // Set as the sheet closes, until the box has seen where focus went.
  const handBack = useRef(false);
  const shown = game.detail.length === 0 || state.kind === 'published';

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

  return (
    <div ref={ref} role="region" aria-label="Fill in this game" className={`${fillInBoxClass} ${className}`}>
      <div className={fillInRowClass}>
        <span className={fillInIconClass} aria-hidden="true">
          <ListIcon />
        </span>
        <div className={fillInTextClass}>
          <h4 className={fillInNameClass} tabIndex={-1} data-focus-target="fill-in">
            Write-up
          </h4>
          <span className={`${fillInStateClass} ${state.kind === 'waiting' ? fillInWaitingClass : ''}`} role="status">
            {state.kind === 'checking' && 'Checking for a draft…'}
            {state.kind === 'none' && 'None yet'}
            {state.kind === 'drafting' && 'Writing a draft from the rulebook and the description…'}
            {state.kind === 'waiting' && 'A draft is waiting for you'}
          </span>
        </div>
        {(state.kind === 'none' || state.kind === 'drafting') && (
          <button
            type="button"
            className={fillInButtonClass}
            disabled={state.kind === 'drafting'}
            onClick={() => void draftNow()}
          >
            Draft now
          </button>
        )}
        {state.kind === 'waiting' && (
          <button type="button" className={fillInButtonClass} aria-haspopup="dialog" onClick={() => setReviewing(true)}>
            Review the draft
          </button>
        )}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {reviewing && state.kind === 'waiting' && (
        <WriteUpSheet
          gameId={game.slug}
          name={game.name}
          img={game.img}
          draft={state.draft}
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
