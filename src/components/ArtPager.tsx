import { Fragment, useRef } from 'react';
import { usePageSwipe } from '../hooks/usePageSwipe';
import type { PagerControls } from '../hooks/useVersionPager';

/**
 * A small arrow on the art's side, shown while a pointer is over the picture. It
 * turns the page itself, above the half-button under it: the owner's pencil has a
 * tap area over the art's middle (z-30) that would otherwise take the click.
 */
function PagerArrow({ dir, onTurn }: { dir: 'left' | 'right'; onTurn: () => void }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute top-1/2 z-40 grid size-4 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/55 text-on-fill opacity-0 transition-opacity can-hover:group-hover/art:opacity-100 ${dir === 'left' ? 'left-0.5' : 'right-0.5'}`}
      onClick={(e) => {
        e.stopPropagation();
        onTurn();
      }}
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

// A dot is 24px square (WCAG 2.5.8) and its tap area reaches 44px up and down
// but only to its own 24px cell across: two dots side by side would otherwise
// overlap, and a tap on one could land on the next.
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
          <Fragment key={dir}>
            <button
              type="button"
              aria-label={`${dir === 'left' ? 'Previous' : 'Next'}: ${pageLabel(pager, (to + pages) % pages)}`}
              data-lint-ok="overlapping: Jess 2026-12-21 approved the dots and the gold awards sticker sitting over the cover's two halves, which turn the same pages"
              className={`absolute inset-y-0 z-5 w-1/2 cursor-pointer ${dir === 'left' ? 'left-0 after:right-0 after:-left-1' : 'right-0 after:-right-1 after:left-0'} after:absolute after:inset-y-0 after:content-['']`}
              onClick={(e) => {
                e.stopPropagation();
                go(to);
              }}
            />
            <PagerArrow dir={dir} onTurn={() => go(to)} />
          </Fragment>
        );
      })}
      <span className={`absolute inset-x-0 -bottom-0.5 z-10 flex justify-center`}>
        {pages > 4 ? (
          <span className="mb-1 rounded-full bg-black/55 px-1.5 text-[12px] leading-4 font-semibold text-on-fill tabular-nums">
            {at + 1}/{pages}
          </span>
        ) : (
          <span
            className="flex rounded-full bg-black/45 px-0.5"
            data-lint-ok="tap-area: Jess 2026-12-21 kept the dots side by side, as a tap on either half of the cover turns it too; overlapping: the dots sit over the cover's two halves, which turn the same pages"
          >
            {Array.from({ length: pages }, (_, i) => (
              <button
                key={i}
                type="button"
                aria-label={pageLabel(pager, i)}
                aria-current={i === at}
                className={`${dotTapClass} grid size-6 cursor-pointer place-items-center`}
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
