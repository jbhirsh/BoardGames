import type { RulebookReview } from '../client/fillInApi';
import ExternalLink from './ExternalLink';
import {
  fillInButtonClass,
  fillInQuietButtonClass,
  reviewActionsClass,
  reviewBadClass,
  reviewChecksClass,
  reviewOkClass,
  reviewPageClass,
  reviewPanelClass,
  reviewRowClass,
  reviewSourceClass,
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
 * A rulebook a fill-in run found, for the owner to look at before it goes
 * public (#391): where it came from, whether it is the publisher's, the PDF's
 * first page, what Claude checked about it (this game, its edition, English,
 * the full rules), a link to open the PDF at its source, and Approve or Turn
 * down. Nothing here is public: Approve is what puts it on the site. The
 * words are Claude's, kept plain by the API, and shown as text; the page is a
 * data address, so nothing loads from the web.
 */
export default function RulebookReviewPanel({ review, name, busy, onApprove, onTurnDown }: Props) {
  return (
    <div className={reviewPanelClass} role="group" aria-label={`Rulebook found for ${name}`}>
      <p className={reviewSourceClass}>
        <strong>{review.sourceWords}</strong>: {review.host} ({review.publisher}), {review.pages}{' '}
        {review.pages === 1 ? 'page' : 'pages'}, {sizeOf(review.size)}.{' '}
        <ExternalLink href={review.url} className="font-semibold text-blue underline">
          Open the PDF at {review.host}
        </ExternalLink>
      </p>
      <div className={reviewRowClass}>
        <img src={review.firstPage} alt={`First page of the rulebook found for ${name}`} className={reviewPageClass} />
        <ul className={reviewChecksClass} aria-label="What Claude checked">
          {review.checks.map((check) => (
            <li key={check.label} className={check.ok ? reviewOkClass : reviewBadClass}>
              <span aria-hidden="true">{check.ok ? '✓ ' : '✗ '}</span>
              <span className="font-semibold">{check.label}</span>
              <span className="sr-only">{check.ok ? ': yes. ' : ': no. '}</span>
              {check.note ? ` ${check.note}` : ''}
            </li>
          ))}
        </ul>
      </div>
      <div className={reviewActionsClass}>
        <button type="button" className={fillInButtonClass} disabled={busy} onClick={onApprove}>
          Approve
        </button>
        <button type="button" className={fillInQuietButtonClass} disabled={busy} onClick={onTurnDown}>
          Turn down
        </button>
      </div>
    </div>
  );
}
