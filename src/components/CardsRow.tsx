import { useEffect, useState, type ReactNode } from 'react';
import { generateCards, loadCards, type Generated, type OwnerCard } from '../client/gameCardsApi';
import type { CardKind } from '../data/gameCards';
import { customOf, missingKinds, rowState } from '../utils/cardsRow';
import { customCalculatorIssueUrl } from '../utils/toolIdeaIssue';
import type { EditTarget } from '../utils/editTarget';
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
import ExternalLink from './ExternalLink';
import RowNotices from './RowNotices';
import ReviewCardsSheet from './ReviewCardsSheet';
import { tapTargetClass } from './sharedClasses';

const diamond = (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="mr-1.5 inline size-3 align-middle text-text3">
    <path d="M8 1.5 14.5 8 8 14.5 1.5 8z" fill="currentColor" />
  </svg>
);

const dot = <span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full bg-warn-fg align-middle" />;

/**
 * The Setup and score row of the edit sheet (#517): where the game's three
 * cards (setup, Scoring Rules, Score Calculator) stand, and the tap that
 * drafts them. Generate has Claude draft all three from the rulebook on the
 * owner's tap, never on its own, each part saved as a draft; Review opens
 * them (ReviewCardsSheet) to approve or discard part by part. Four states:
 *   - nothing drafted: Generate;
 *   - a draft waiting, or everything approved: Review;
 *   - a game that needs a custom calculator: says why in the review, and
 *     Open issue opens a prefilled GitHub issue (no token).
 * A part with no card (nothing sourced for it, or discarded) can be asked
 * for again while the others are drafts or approved: the pill is Generate
 * then, asking Claude for only those parts. Nothing replaces a draft under
 * review or an approved part, and with every part there Claude is never
 * asked (to draft a part again, discard it in the review, then Generate).
 * The row opens the review too, wherever there is something to see. Read
 * once, when the sheet opens.
 */
export default function CardsRow({ target }: { target: EditTarget }) {
  const [cards, setCards] = useState<OwnerCard[] | null>(null);
  const [left, setLeft] = useState<Generated['unsourced']>([]);
  const [generating, setGenerating] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    void loadCards(target.id, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setCards(result.data);
      else setError(result.error);
    });
    return () => abort.abort();
  }, [target.id]);

  const run = async (kinds?: readonly CardKind[]) => {
    setGenerating(true);
    setError(null);
    setNote(null);
    const result = await generateCards(target.id, kinds);
    if (!result.ok) {
      setGenerating(false);
      return setError(result.error);
    }
    // The answer holds the parts it saved and any approved one it kept: read them all as they stand.
    const now = await loadCards(target.id);
    setGenerating(false);
    const { kept, notStored, unsourced } = result.data;
    setLeft(unsourced);
    const said = [
      notStored.length > 0 && `Nothing sourced for ${notStored.join(', ')}.`,
      kept.length > 0 && `Kept the approved ${kept.join(', ')}.`,
    ].filter(Boolean);
    if (said.length > 0) setNote(said.join(' '));
    const standing = now.ok ? now.data : result.data.cards;
    setCards(standing);
    // Only a new draft is worth opening: a run that kept every approved part has nothing to review, and says so in the row.
    if (standing.some((c) => c.status === 'draft')) setReviewing(true);
  };

  const parts = cards ?? [];
  const state = rowState(parts);
  const custom = customOf(parts);
  // What Generate would ask Claude for: every part when none exists, else only the parts with no card, so it never
  // replaces a draft under review and never runs (or says Regenerate) when every part is approved.
  const missing = missingKinds(parts);
  let status: ReactNode = 'Not drafted';
  if (generating) status = 'Drafting…';
  else if (cards === null && error === null) status = 'Reading…';
  else if (state === 'draft') status = <>{dot}Draft ready to review</>;
  else if (state === 'custom') status = <>{diamond}Needs custom score</>;
  else if (state === 'approved') status = <>{check}Created</>;
  const opens = state !== 'none' && !generating;

  return (
    <>
      <div
        role="presentation"
        className={`${rowClass}${opens ? `${openRowClass}` : ''}`}
        onClick={opens ? () => setReviewing(true) : undefined}
      >
        {docIcon}
        {opens ? (
          <button
            type="button"
            className={wayInClass}
            aria-haspopup="dialog"
            aria-label={`Review the cards for ${target.name}`}
            onClick={(e) => {
              e.stopPropagation();
              setReviewing(true);
            }}
          >
            <span className={labelClass}>Setup and score</span>
            <span className={stateClass} role="status">
              {status}
            </span>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <span className={labelClass}>Setup and score</span>
            <span className={stateClass} role="status">
              {status}
            </span>
          </div>
        )}
        {generating ? (
          <button
            type="button"
            className={`flex size-8 flex-none cursor-wait items-center justify-center text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
            aria-disabled="true"
            aria-label="Generating"
          >
            {bigSpinner}
          </button>
        ) : missing.length > 0 ? (
          <button
            type="button"
            className={pillClass}
            aria-label="Generate setup and score"
            onClick={(e) => {
              e.stopPropagation();
              void run(state === 'none' ? undefined : missing);
            }}
          >
            {sparkle}
            Generate
          </button>
        ) : state === 'custom' && custom ? (
          <ExternalLink
            href={customCalculatorIssueUrl(target.name, custom.reason, custom.source?.page)}
            className={pillClass}
            aria-label={`Open issue for a custom calculator for ${target.name}`}
          >
            Open issue
          </ExternalLink>
        ) : (
          <button
            type="button"
            className={pillClass}
            onClick={(e) => {
              e.stopPropagation();
              setReviewing(true);
            }}
          >
            Review
          </button>
        )}
      </div>
      {state === 'custom' && custom && (
        <p className="pr-3 pb-3 pl-16.5 text-[12px] text-text2">
          Why: {custom.reason}
          {custom.source ? ` (p.${custom.source.page})` : ''}
        </p>
      )}
      <RowNotices note={note} error={error} />
      {reviewing && parts.length > 0 && (
        <ReviewCardsSheet
          gameId={target.id}
          name={target.name}
          cards={parts}
          unsourced={left}
          onChange={setCards}
          onClose={() => setReviewing(false)}
        />
      )}
    </>
  );
}
