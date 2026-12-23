import { useId, useState } from 'react';
import { KW } from '../data/keywords';
import type { PreviewDetails } from '../utils/lookupNotice';
import { adminMutedClass } from './formClasses';
import { cardMoreClass, tapTargetClass } from './sharedClasses';
import { timeLabel } from '../utils/timeLabel';

const playersText = (min: number, max: number) => (min === max ? `${min}` : max >= 99 ? `${min}+` : `${min}–${max}`);

/**
 * What BoardGameGeek has for a game, shown before anything is stored: on
 * the owner's add form and queue (AdminPanel) and on the page an emailed
 * approve link opens (EmailedDecisionPage). In a queued suggestion's row
 * it sits close under the name, on grey; `className` sets its margin
 * where the page spaces it (14px above it otherwise).
 */
export default function PreviewCard({
  details,
  queued = false,
  className,
  onEditArt,
  artSrc,
}: {
  details: PreviewDetails;
  queued?: boolean;
  className?: string;
  /** Makes the cover a button that opens the box art sheet (the owner's forms). */
  onEditArt?: () => void;
  /** The cover the owner picked, shown in place of BoardGameGeek's picture. */
  artSrc?: string | null;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const descId = useId();
  const facts = [`${playersText(details.min, details.max)} ${details.max === 1 ? 'player' : 'players'}`];
  if (details.mins > 0) facts.push(timeLabel(0, details.mins));
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border border-border p-3 ${queued ? 'bg-bg2' : 'bg-surface'} ${className ?? (queued ? 'mt-0.5' : 'mt-3.5')}`}
    >
      {(details.img || onEditArt) && (
        <div className="relative size-16 flex-none rounded-control border border-border bg-art-matte">
          {(artSrc ?? details.img) && (
            <img
              className="size-full rounded-control object-contain filter-(--art-dim)"
              src={(artSrc ?? details.img) as string}
              alt=""
              width={64}
              height={64}
            />
          )}
          {onEditArt && (
            <button
              type="button"
              className="absolute inset-0 cursor-pointer rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
              aria-label={`Change box art for ${details.name}`}
              onClick={onEditArt}
            >
              <span
                className="absolute right-0.5 bottom-0.5 flex size-5 items-center justify-center rounded-full bg-scrim/70 text-on-fill"
                aria-hidden="true"
              >
                <svg viewBox="0 0 16 16" fill="none" className="size-3">
                  <path
                    d="M11 2.5l2.5 2.5L6 12.5 2.5 13.5 3.5 10z"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </button>
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[14px] font-semibold text-dark">
          {details.name}
          {details.year !== undefined && <span className={adminMutedClass}> ({details.year})</span>}
        </p>
        <p className={adminMutedClass}>{facts.join(' · ')}</p>
        {/* BoardGameGeek's summary is the game's line, as its card will
            open on, and More shows the description that gets saved. Without
            a summary, four lines of the description show. */}
        {details.summary ? (
          <p className="text-[14px] leading-[1.45] text-text" id={descId}>
            {moreOpen ? details.desc : details.summary}
            {details.desc && (
              <>
                {' '}
                <button
                  type="button"
                  className={`${cardMoreClass} ${tapTargetClass}`}
                  aria-expanded={moreOpen}
                  aria-controls={descId}
                  aria-label={`${moreOpen ? 'Less' : 'More'} about ${details.name}`}
                  onClick={() => setMoreOpen((o) => !o)}
                >
                  {moreOpen ? 'Less' : 'More'}
                </button>
              </>
            )}
          </p>
        ) : (
          details.desc && <p className="text-[14px] leading-[1.45] text-text">{details.desc}</p>
        )}
        {details.kw.length > 0 && (
          <ul className="mt-1 flex flex-wrap gap-2" aria-label="Keywords">
            {details.kw.map((k) => (
              <li key={k} className="rounded-[20px] border border-border bg-bg2 px-2 py-0.5 text-[12px] text-text2">
                {KW[k as keyof typeof KW] ?? k}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
