import { useState, type ReactNode } from 'react';
import type { RulebookPages } from '../hooks/useRulebookPages';
import {
  reviewArrowClass,
  reviewPageClass,
  reviewPageColumnClass,
  reviewPageFrameClass,
  reviewPagerClass,
  reviewPageWrapClass,
} from './writeUpClasses';

interface Props {
  drawn: RulebookPages;
  /** What a page's picture is called, after "Page 2 of ". */
  name: string;
  /** What shows where the pages can't be drawn. */
  failed: string;
  /** The link out of the page's corner. */
  children: ReactNode;
}

/** A rulebook's pages one at a time, with arrows to turn them. */
export default function RulebookPageColumn({ drawn, name, failed, children }: Props) {
  const [page, setPage] = useState(0);
  const last = drawn.pictures.length - 1;
  return (
    <div className={reviewPageColumnClass}>
      <div className={reviewPageWrapClass}>
        <div className={reviewPageFrameClass}>
          {drawn.pictures[page] ? (
            <img src={drawn.pictures[page]} alt={`Page ${page + 1} of ${name}`} className={reviewPageClass} />
          ) : (
            <p role="status" className="p-4 text-center text-[14px] text-text2">
              {drawn.failed ? failed : 'Drawing the pages…'}
            </p>
          )}
        </div>
        {children}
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
  );
}
