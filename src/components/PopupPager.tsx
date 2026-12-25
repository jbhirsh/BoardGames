import { useRef } from 'react';
import { usePageSwipe } from '../hooks/usePageSwipe';
import type { PagerControls } from '../hooks/useVersionPager';
import { HEADER_PILLS, tapTargetClass } from './sharedClasses';

/** Most dots shown at once: 7 of 44px is 308px, inside the 402px phone's hero. */
const DOTS_SHOWN = 7;

const label = (p: PagerControls, i: number) => (i === 0 ? p.name : (p.fitting[i - 1]?.name ?? ''));

const arrowClass = `${tapTargetClass} absolute! bottom-0.5 z-5 grid size-8 cursor-pointer place-items-center rounded-full border border-white/30 bg-black/55 text-white backdrop-blur-[6px] focus-visible:shadow-[0_0_0_6px_var(--color-black)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white max-sm:hidden`;

/**
 * The version controls over a hero (CardPopup's `heroControls`): 8px dots at its foot in 44px tap areas. Phones drop
 * arrows; swipe or dot turns. `footDots`: the pop-up footer draws them (VersionDots, plain), no arrows.
 */
export default function PopupPager({ pager, footDots = false }: { pager: PagerControls; footDots?: boolean }) {
  const { pages, at, go } = pager;
  const marker = useRef<HTMLSpanElement>(null);
  usePageSwipe(marker, pages, at, go);
  if (pages < 2) return null;
  return (
    <>
      <span ref={marker} hidden />
      {!footDots && at > 0 && (
        <button
          type="button"
          className={`${arrowClass} left-3`}
          data-lint-ok="buried: Jess 2026-12-24 kept the page dots sitting over the box art and its arrows"
          aria-label={`Previous: ${label(pager, at - 1)}`}
          onClick={() => go(at - 1)}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m15 5-7 7 7 7" />
          </svg>
        </button>
      )}
      {!footDots && at < pages - 1 && (
        <button
          type="button"
          className={`${arrowClass} right-3`}
          data-lint-ok="buried: Jess 2026-12-24 kept the page dots sitting over the box art and its arrows"
          aria-label={`Next: ${label(pager, at + 1)}`}
          onClick={() => go(at + 1)}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m9 5 7 7-7 7" />
          </svg>
        </button>
      )}
      {!footDots && <VersionDots pager={pager} />}
    </>
  );
}

/**
 * The version dots: a dark pill over a hero's art, or plain dots (`plain`, a pop-up's footer). One marker glides.
 * Clips only across, so 44px taps pass the 24px pill. Over art use `white`, never `on-fill`
 * (dark tints blacken it).
 */
export function VersionDots({
  pager,
  plain = false,
  className = '',
}: {
  pager: PagerControls;
  plain?: boolean;
  className?: string;
}) {
  const { pages, at, go } = pager;
  if (pages < 2) return null;
  const first = Math.min(Math.max(at - Math.floor(DOTS_SHOWN / 2), 0), Math.max(pages - DOTS_SHOWN, 0));
  const shown = Math.min(pages, DOTS_SHOWN);
  return (
    <div
      role="group"
      aria-label="Versions"
      className={`${plain ? 'relative mx-auto mb-1 h-6' : 'absolute bottom-1.5 left-1/2 h-6 -translate-x-1/2 border border-white/30 bg-black/55 backdrop-blur-[6px]'} overflow-x-clip rounded-full ${className}`}
      style={{ ...(plain ? {} : HEADER_PILLS), width: shown * 44 + (plain ? 0 : 2) }}
    >
      <div
        className="relative flex h-full transition-transform duration-350 ease-glide"
        style={{ transform: `translateX(${-first * 44}px)` }}
      >
        {Array.from({ length: pages }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-label={label(pager, i)}
            aria-current={i === at ? 'true' : undefined}
            tabIndex={i >= first && i < first + shown ? undefined : -1}
            onClick={() => go(i)}
            className={`${tapTargetClass} group/dot grid h-full w-11 shrink-0 cursor-pointer place-items-center focus-visible:outline-2 focus-visible:-outline-offset-2 ${plain ? 'focus-visible:outline-blue' : 'focus-visible:outline-white'}`}
          >
            <span className={`size-2 rounded-full ${plain ? 'bg-text3/60' : 'bg-white/60'}`} />
          </button>
        ))}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 left-0 size-2 rounded-full transition-transform duration-350 ease-glide ${plain ? 'bg-dark' : 'bg-white'}`}
          style={{ transform: `translate(${at * 44 + 18}px, -50%)` }}
        />
      </div>
    </div>
  );
}
