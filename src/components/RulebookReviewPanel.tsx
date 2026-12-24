import { useState } from 'react';
import { useRulebookPages } from '../hooks/useRulebookPages';
import type { RulebookReview } from '../client/fillInApi';
import ExternalLink from './ExternalLink';
import { tapTargetClass } from './sharedClasses';
import {
  reviewActionsClass,
  reviewApproveClass,
  reviewArrowClass,
  reviewBadClass,
  reviewChecksClass,
  reviewOkClass,
  reviewOpenClass,
  reviewPageWrapClass,
  reviewPageClass,
  reviewPageColumnClass,
  reviewPageFrameClass,
  reviewPagerClass,
  reviewPanelClass,
  reviewRowClass,
  reviewTurnDownClass,
} from './writeUpClasses';

interface Props {
  review: RulebookReview;
  name: string;
  /** Whether Approve or Turn down is on its way. */
  busy: boolean;
  onApprove: () => void;
  onTurnDown: () => void;
}

/** The size of a PDF in words, "3.2 MB". */
const sizeOf = (bytes: number) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Labels of two checks the panel adds to (mirrors api/_resolvers/rulebookReview.ts; `api` and `src`
 * can't import each other). Source links to the site and warns on failure. Full rules shows the
 * PDF's length.
 */
const SOURCE = 'Source';
const FULL_RULES = 'Full rules';

/**
 * A fill-in rulebook awaiting the owner (#391): first pages, a source link, Claude's checks,
 * Approve or Turn down. Only Approve publishes. Claude's words are plain text from the API. Pages
 * are drawn from the site's saved PDF, loading nothing else.
 */
export default function RulebookReviewPanel({ review, name, busy, onApprove, onTurnDown }: Props) {
  const [page, setPage] = useState(0);
  const drawn = useRulebookPages(review.pdfUrl);
  const last = drawn.pictures.length - 1;
  const pages = drawn.pages;
  const pagesWord = pages === 1 ? 'page' : 'pages';
  return (
    <div className={reviewPanelClass} role="group" aria-label={`Rulebook found for ${name}`}>
      <div className={reviewRowClass}>
        <div className={reviewPageColumnClass}>
          <div className={reviewPageWrapClass}>
            <div className={reviewPageFrameClass}>
              {drawn.pictures[page] ? (
                <img
                  src={drawn.pictures[page]}
                  alt={`Page ${page + 1} of the rulebook found for ${name}`}
                  className={reviewPageClass}
                />
              ) : (
                <p role="status" className="p-4 text-center text-[14px] text-text2">
                  {drawn.failed ? "The pages couldn't be drawn: open the PDF at its source." : 'Drawing the pages…'}
                </p>
              )}
            </div>
            <ExternalLink href={review.url} className={reviewOpenClass} aria-label={`Open the PDF at ${review.host}`}>
              <span aria-hidden="true">↗</span>
            </ExternalLink>
          </div>
          {last > 0 && (
            <div className={reviewPagerClass}>
              <button
                type="button"
                className={reviewArrowClass}
                aria-label="Previous page"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <span aria-hidden="true">‹</span>
              </button>
              <span aria-live="polite">
                {page + 1} / {drawn.pictures.length}
              </span>
              <button
                type="button"
                className={reviewArrowClass}
                aria-label="Next page"
                disabled={page === last}
                onClick={() => setPage(page + 1)}
              >
                <span aria-hidden="true">›</span>
              </button>
            </div>
          )}
        </div>
        <ul className={reviewChecksClass} aria-label="What Claude checked">
          {review.checks.map((check) => (
            <li key={check.label} className={check.ok ? reviewOkClass : reviewBadClass}>
              <span
                aria-hidden="true"
                className="mt-px flex size-5 flex-none items-center justify-center rounded-full border border-border2 text-[12px] text-ok-fg"
              >
                {check.ok ? '✓' : check.label === SOURCE ? '!' : '✗'}
              </span>
              <span className="min-w-0">
                {check.label === SOURCE ? (
                  <ExternalLink
                    href={`https://${review.host}`}
                    className={`font-semibold underline ${tapTargetClass}`}
                    aria-label={`${SOURCE}: ${review.host}`}
                  >
                    {check.label}
                  </ExternalLink>
                ) : (
                  <span className="font-semibold">{check.label}</span>
                )}
                <span className="sr-only">{check.ok ? ': yes. ' : ': no. '}</span>{' '}
                {/* A pass needs no reason (the page is there to judge); a fail says why. The Source's note is its short line either way. */}
                {(check.ok ? check.label === SOURCE : true) && check.note}
                {check.label === FULL_RULES &&
                  ` ${pages === null ? '' : `${pages} ${pagesWord} · `}${sizeOf(review.size)}`}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className={reviewActionsClass}>
        <button type="button" className={reviewTurnDownClass} disabled={busy} onClick={onTurnDown}>
          Turn down
        </button>
        <button type="button" className={reviewApproveClass} disabled={busy} onClick={onApprove}>
          Approve
        </button>
      </div>
    </div>
  );
}
