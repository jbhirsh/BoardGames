import { useEffect, useState, type ReactNode } from 'react';
import { generateCards, loadCards, type Generated, type OwnerCard } from '../client/gameCardsApi';
import { CARD_KINDS, type CardKind } from '../data/gameCards';
import { useGames } from '../context/useGames';
import { missingKinds, rowState } from '../utils/cardsRow';
import type { EditTarget } from '../utils/editTarget';
import {
  bigSpinner,
  docIcon,
  labelClass,
  openRowClass,
  pillClass,
  rowClass,
  sparkle,
  statusAlert,
  statusCheck,
  statusDot,
  wayInClass,
} from './editRowParts';
import StatusLine from './StatusLine';
import RowNotices from './RowNotices';
import ReviewCardsSheet from './ReviewCardsSheet';
import { useConfirm } from './ConfirmSheet';
import { tapTargetClass } from './sharedClasses';

/** The row's icon and status line. */
function rowStatus(cards: OwnerCard[] | null, generating: boolean, failed: boolean): [ReactNode, string] {
  if (generating) return [null, 'Drafting…'];
  if (cards === null && !failed) return [null, 'Reading…'];
  const parts = cards ?? [];
  const state = rowState(parts);
  // Parts with no card, for the status line. The review drafts those and redrafts drafts. Discard an approved
  // part to redraft it.
  const missing = missingKinds(parts);
  if (state !== 'custom' && state !== 'none' && missing.length > 0) {
    const written = `${CARD_KINDS.length - missing.length} of ${CARD_KINDS.length} parts written`;
    return [statusAlert, `${state === 'draft' ? 'Draft: ' : ''}${written}`];
  }
  if (state === 'draft') return [statusDot, 'Draft ready to review'];
  // The calculator is the part that can't be approved, so the others' count is what stands: the review says why.
  if (state === 'custom') return [statusAlert, `${parts.length - 1} of ${CARD_KINDS.length} approved`];
  if (state === 'approved') return [statusCheck, 'Approved'];
  return [null, 'Not drafted'];
}

/**
 * The edit sheet's Setup and score row (#517): the cards' state, read once on open. A tap drafts or reviews.
 * Regenerate keeps approved parts and asks before replacing a draft.
 */
export default function CardsRow({
  target,
  openAtStart = false,
}: {
  target: EditTarget;
  /** Open the review as soon as there is a card to see (a sub-game's pencil goes straight to its cards). */ openAtStart?: boolean;
}) {
  const part = target.part?.slug ?? '';
  const [cards, setCards] = useState<OwnerCard[] | null>(null);
  const [left, setLeft] = useState<Generated['unsourced']>([]);
  const [generating, setGenerating] = useState(false);
  const [drafting, setDrafting] = useState<readonly CardKind[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    void loadCards(target.id, part, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) {
        setCards(result.data);
        if (openAtStart && result.data.length > 0) setReviewing(true);
      } else setError(result.error);
    });
    return () => abort.abort();
  }, [target.id, part, openAtStart]);

  const run = async (kinds?: readonly CardKind[]) => {
    setGenerating(true);
    setDrafting(kinds ?? CARD_KINDS);
    setError(null);
    setNote(null);
    const result = await generateCards(target.id, kinds, part);
    if (!result.ok) {
      setGenerating(false);
      return setError(result.error);
    }
    // The answer holds the parts it saved and any approved one it kept: read them all as they stand.
    const now = await loadCards(target.id, part);
    setGenerating(false);
    const { kept, unsourced } = result.data;
    setLeft(unsourced);
    setNote(kept.length > 0 ? `Kept the approved ${kept.join(', ')}.` : '');
    setCards(now.ok ? now.data : result.data.cards);
    if (result.data.cards.some((card) => card.status === 'draft')) setReviewing(true);
  };

  const { reload } = useGames();
  const { ask, dialog } = useConfirm();
  const parts = cards ?? [];
  const state = rowState(parts);
  // Parts with no card, for the status line. The review drafts those and redrafts drafts. Discard an approved
  // part to redraft it.
  const missing = missingKinds(parts);
  const [icon, status] = rowStatus(cards, generating, error !== null);
  const stateLine = <StatusLine icon={icon}>{status}</StatusLine>;
  // Like the other rows: Generate while there is nothing, Regenerate after. Approved parts are never redrafted.
  let verb: 'Generate' | 'Regenerate' | null = null;
  if (parts.length === 0) verb = 'Generate';
  else if (state !== 'approved' || missing.length > 0) verb = 'Regenerate';
  const opens = cards !== null && !generating;

  return (
    <>
      <div
        role="presentation"
        className={`${rowClass}${opens ? `${openRowClass}` : ''}`}
        onClick={opens ? () => setReviewing(true) : undefined}
      >
        {docIcon}
        {opens ? (
          <button type="button" className={wayInClass} aria-haspopup="dialog">
            <span className={labelClass}>Setup and score</span>
            {stateLine}
            <span className="sr-only">{`, Review the cards for ${target.part?.name ?? target.name}`}</span>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <span className={labelClass}>Setup and score</span>
            {stateLine}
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
        ) : (
          verb && (
            <button
              type="button"
              className={pillClass}
              aria-label={`${verb} setup and score`}
              onClick={(e) => {
                e.stopPropagation();
                // A draft may hold the owner's own edits, and drafting again replaces it.
                if (!parts.some((c) => c.status === 'draft')) return void run();
                ask({
                  title: 'Regenerate the drafts?',
                  body: 'Drafts are replaced with new ones drafted from the rulebook.',
                  yes: 'Regenerate',
                  run: () => void run(),
                });
              }}
            >
              {sparkle}
              {verb}
            </button>
          )
        )}
      </div>
      <RowNotices note={note} error={error} />
      {dialog}
      {reviewing && (
        <ReviewCardsSheet
          gameId={target.id}
          part={part}
          name={target.part?.name ?? target.name}
          cards={parts}
          unsourced={left}
          generating={generating}
          drafting={drafting}
          onGenerate={(kind) => void run([kind])}
          onChange={(next) => {
            setCards(next);
            // The game's page behind the sheet reads these cards from their query, which `reload` asks again.
            reload();
          }}
          onClose={() => setReviewing(false)}
        />
      )}
    </>
  );
}
