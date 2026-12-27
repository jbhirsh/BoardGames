import { useEffect, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { revealInStrip } from '../client/revealInStrip';
import { useScrollEdges } from '../hooks/useScrollEdges';
import { rulebookPath, type Rulebook } from '../utils/rulebooks';
import { shownKind } from '../utils/subgames';
import { kindChipClass, kindClasses } from './sharedClasses';

// Tab strip edge fade width; a tab within it is partly hidden. Passed as --strip-fade so the fade
// and scrolling agree.
const STRIP_FADE = 48;

// Ends with more tabs past them fade; a tab cut off ("Monster Box 2 EXPA") showed no scroll hint.
// It reads the strip's fade-start and fade-end marks. Mask black is opacity, so both themes work.
const stripFadeClass =
  '[&.fade-end]:mask-[linear-gradient(to_right,var(--color-black)_calc(100%-var(--strip-fade)),transparent)] [&.fade-start]:mask-[linear-gradient(to_left,var(--color-black)_calc(100%-var(--strip-fade)),transparent)] [&.fade-start.fade-end]:mask-[linear-gradient(to_right,transparent,var(--color-black)_var(--strip-fade),var(--color-black)_calc(100%-var(--strip-fade)),transparent)]';

/** Scrolls the tab strip sideways to its chosen tab, clear of the faded edge. */
function scrollToChosenTab(strip: HTMLElement) {
  const tab = strip.querySelector<HTMLElement>('[aria-current="page"]');
  if (tab) strip.scrollLeft = Math.max(0, tab.offsetLeft - strip.offsetLeft - STRIP_FADE);
}

/** A game's rulebooks as a strip of tabs that scrolls sideways. */
export default function RulebookTabs({
  slug,
  books,
  current,
  arrival,
}: {
  slug: string;
  books: readonly Rulebook[];
  /** The open book's PDF. */
  current: string;
  arrival: unknown;
}) {
  const [edges, stripRef, strip] = useScrollEdges();
  // Scroll the chosen tab clear of the faded edge, as phones hide it. Once per tab, not per render,
  // or re-renders would snap it back. scrollIntoView would also scroll the page.
  useEffect(() => {
    if (strip) scrollToChosenTab(strip);
  }, [strip, current]);
  return (
    <nav
      ref={stripRef}
      // Faded past more tabs, so it reads as scrollable. A spare pixel: WebKit scrolls whole
      // pixels, so a partial one couldn't be fully shown.
      className={`rules-books mb-3.5 flex snap-x snap-proximity scroll-px-(--strip-fade) scrollbar-thin gap-2 overflow-x-auto pe-px pb-1 ${edges.start ? 'fade-start' : ''} ${edges.end ? 'fade-end' : ''} ${stripFadeClass}`}
      style={{ '--strip-fade': `${STRIP_FADE}px` } as CSSProperties}
      aria-label="Rulebooks"
      // Keyboard focus clears the faded edges; browsers leave partly visible tabs, hiding the
      // focus ring.
      onFocus={(e) => revealInStrip(e.currentTarget, e.target as HTMLElement, STRIP_FADE)}
    >
      {books.map((b) => (
        <Link
          key={b.pdf}
          to={rulebookPath(slug, b.part)}
          replace
          state={arrival}
          // The open book's tab is drawn by its aria-current, so the look
          // and what a screen reader hears can't part.
          className="rules-book group/book inline-flex shrink-0 snap-start items-center gap-2 rounded-control border border-border bg-bg2 px-3.5 py-2 text-[14px] font-medium whitespace-nowrap text-text2 [transition:background_0.15s,color_0.15s,border-color_0.15s] hover:not-aria-[current=page]:border-blue-tint/30 hover:not-aria-[current=page]:bg-blue-bg hover:not-aria-[current=page]:text-blue aria-[current=page]:border-dark aria-[current=page]:bg-dark aria-[current=page]:text-surface"
          aria-current={b.pdf === current ? 'page' : undefined}
        >
          {b.label}
          {b.kind && shownKind(b.label, b.kind) && (
            <span
              className={`kind-chip kind-${b.kind} ${kindChipClass} ${kindClasses[b.kind]} group-aria-[current=page]/book:bg-surface/18 group-aria-[current=page]/book:text-surface`}
            >
              {b.kind}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
