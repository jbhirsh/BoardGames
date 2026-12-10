import { useRef } from 'react';
import { usePageSwipe } from '../hooks/usePageSwipe';
import type { PagerControls } from '../hooks/useVersionPager';

/** A small arrow on the art's side, shown while a pointer is over the picture; the half-button under it does the turning. */
function PagerArrow({ dir }: { dir: 'left' | 'right' }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-4 place-items-center rounded-full bg-black/55 text-on-fill opacity-0 transition-opacity can-hover:group-hover/art:opacity-100"
    >
      <svg
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={dir === 'left' ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'} />
      </svg>
    </span>
  );
}

// A dot's tap area reaches 44px up and down but only to its own 14px cell
// across: on a 64px picture two dots 14px apart would otherwise overlap, and a
// tap on one could land on the next.
const dotTapClass =
  "max-sm:relative max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:inset-y-[min(0px,calc(50%-22px))] max-sm:after:content-['']";

const pageLabel = (p: PagerControls, i: number) => (i === 0 ? p.name : (p.fitting[i - 1]?.name ?? ''));

/**
 * The pager's controls over a picture (its parent is `relative group/art`):
 * its right and left halves (buttons, on a card, a line or a row alike), and
 * its dots, or a count past four pages. The dots are
 * white on a dark scrim in both themes, since they sit on box art, never on
 * the page's colour. Nothing for a game with nothing inside it.
 */
export default function ArtPager({ pager }: { pager: PagerControls }) {
  const { pages, at, go } = pager;
  const marker = useRef<HTMLSpanElement>(null);
  usePageSwipe(marker, pages, at, go);
  if (pages < 2) return null;
  return (
    <>
      <span ref={marker} hidden />
      {(['left', 'right'] as const).map((dir) => {
        const to = dir === 'left' ? at - 1 : at + 1;
        return (
          <button
            key={dir}
            type="button"
            aria-label={`${dir === 'left' ? 'Previous' : 'Next'}: ${pageLabel(pager, (to + pages) % pages)}`}
            className={`absolute inset-y-0 z-5 w-1/2 cursor-pointer items-center ${dir === 'left' ? 'left-0 justify-start pl-0.5 after:right-0 after:-left-1' : 'right-0 justify-end pr-0.5 after:-right-1 after:left-0'} flex after:absolute after:inset-y-0 after:content-['']`}
            onClick={(e) => {
              e.stopPropagation();
              go(to);
            }}
          >
            <PagerArrow dir={dir} />
          </button>
        );
      })}
      <span className={`absolute inset-x-0 -bottom-0.5 z-10 flex justify-center`}>
        {pages > 4 ? (
          <span className="mb-1 rounded-full bg-black/55 px-1.5 text-[12px] leading-4 font-semibold text-on-fill tabular-nums">
            {at + 1}/{pages}
          </span>
        ) : (
          <span className="flex rounded-full bg-black/45 px-0.5">
            {Array.from({ length: pages }, (_, i) => (
              <button
                key={i}
                type="button"
                aria-label={pageLabel(pager, i)}
                aria-current={i === at}
                className={`${dotTapClass} grid h-4 w-3.5 cursor-pointer place-items-center`}
                onClick={(e) => {
                  e.stopPropagation();
                  go(i);
                }}
              >
                <span className={`size-1.5 rounded-full ${i === at ? 'bg-on-fill' : 'bg-on-fill/50'}`} />
              </button>
            ))}
          </span>
        )}
      </span>
    </>
  );
}
