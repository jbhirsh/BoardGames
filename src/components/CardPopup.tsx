import { createPortal } from 'react-dom';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Award, KeywordId } from '../data/types';
import type { Game } from '../data/types';
import { useSheetDismiss } from '../hooks/useSheetDismiss';
import { releaseScrollLock } from '../hooks/useScrollLock';
import Backdrop from './Backdrop';
import GameDetail from './GameDetail';
import { AwardsSection } from './AwardsBadge';
import { FactPills, KeywordsLine } from './HeaderFacts';
import TintedHeader from './TintedHeader';
import { NameWithTag } from './KindTag';
import { cornerArtClass, tapTargetClass } from './sharedClasses';

interface Props {
  id: string;
  name: string;
  img?: string;
  /** The art's edge colour, behind the cover band; the art matte without it. */
  imgEdge?: string;
  /** The owner's pencil on the art's top-right corner (CardEditButton, large). */
  artEdit?: ReactNode;
  /** The hero's pager (PopupPager): it draws nothing over the band (the dots are in the footer) and only turns the page on a swipe. */
  heroControls?: ReactNode;
  /** A round button beside the ✕, drawn with `popupHeadButtonClass` (the owner's Log a play). */
  action?: ReactNode;
  /** Which way the page just turned (1 forward, -1 back, 0 none): the text slides in from that side. */
  turn?: number;
  players: string;
  dur?: string;
  /** The difficulty's bars (DifficultyMeta), where the game has them. */
  difficulty?: ReactNode;
  /** Lines under the meta: an expansion's base game, who suggested it. */
  extra?: ReactNode;
  /** A pill that leads the keywords. */
  lead?: ReactNode;
  /** Beside the name, on its line: the kind of a game inside another ("Expansion"). */
  tag?: ReactNode;
  kw: KeywordId[];
  short: string;
  detail?: Game['detail'];
  awards?: Award[];
  /** More of the write-up's sections, after the awards (the games inside it, the owner's controls). */
  children?: ReactNode;
  /** The pinned bar at the bottom: Play, or a wishlist entry's vote and links. */
  foot?: ReactNode;
  onClose: () => void;
}

const headButtonClass = `${tapTargetClass} absolute! top-3 z-10 grid size-8 cursor-pointer place-items-center rounded-full border border-border bg-bg2 text-text2 hover:bg-bg3 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`;
const closeClass = `${headButtonClass} right-3`;
/** A button beside the ✕ (CardPopup's `action`): the same round button, 8px to its left. */
export const popupHeadButtonClass = `${headButtonClass} right-13`;

/** The custom scroll indicator's gap from the sheet's top and bottom, and above the foot bar. */
const SCROLL_INSET = 20;
const SCROLL_GAP = 8;

/** The slide a turned page comes in with (a class literal each, so Tailwind finds them). */
const slideClass = (turn: number) => (turn > 0 ? 'animate-page-next' : turn < 0 ? 'animate-page-prev' : '');

/** A name longer than this steps down from 30px to 22px, so it wraps to fewer lines beside the art. */
const LONG_NAME = 16;

/** The name beside the art, its tag on the end of its last line; `reserve` keeps the first line clear of the corner buttons. */
function TitleRow({ name, tag, reserve }: { name: string; tag?: ReactNode; reserve: string }) {
  return (
    <h2
      className={`${name.length > LONG_NAME ? 'text-[22px]' : 'text-[30px]'} leading-[1.1] font-bold text-dark`}
      style={{ '--color-gold': 'var(--color-dark)' } as CSSProperties}
    >
      {/* the corner controls sit over the first line only: a float leaves the lines below their full width */}
      <span className={`float-right h-lh ${reserve}`} aria-hidden="true" />
      <NameWithTag name={name} tag={tag} />
    </h2>
  );
}

/**
 * A game's pop-up: what a card, a list row and a phone line all open when
 * tapped (no chevron, no in-place expansion). A bottom sheet on a phone, a
 * centred dialog (640px at most) from sm: up: its box art on the art-matte
 * band, the name, players, time and difficulty, every keyword, the short
 * line, the write-up and awards, then whatever the caller adds, with the
 * foot pinned in a blurred bar. Escape, the backdrop and the X close it; on
 * a phone a swipe down does too, from the cover or from the write-up once
 * it is scrolled to its top (touch listeners are non-passive so the page
 * doesn't scroll under the drag).
 */
export default function CardPopup({
  id,
  name,
  img,
  imgEdge,
  artEdit,
  heroControls,
  action,
  turn = 0,
  players,
  dur,
  difficulty,
  extra,
  lead,
  tag,
  kw,
  short,
  detail,
  awards,
  children,
  foot,
  onClose,
}: Props) {
  const { modalRef: ref, panelRef, scrollRef, animClose, onTransitionEnd } = useSheetDismiss(onClose);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);

  // The native scrollbar would meet the rounded corners, so it is hidden and
  // the sheet draws a thin one inset from them, ending above the foot bar.
  useEffect(() => {
    const sc = scrollRef.current!;
    const th = thumbRef.current!;
    const tr = trackRef.current!;
    const draw = () => {
      const { scrollTop, scrollHeight, clientHeight } = sc;
      const bar = sc.querySelector<HTMLElement>('[data-sheet-foot]')?.offsetHeight ?? 0;
      const bottom = bar ? bar + SCROLL_GAP : SCROLL_INSET;
      tr.style.bottom = `${bottom}px`;
      const track = clientHeight - SCROLL_INSET - bottom;
      if (scrollHeight <= clientHeight + 1) {
        th.style.opacity = '0';
        return;
      }
      const h = Math.max(32, (clientHeight / scrollHeight) * track);
      th.style.height = `${h}px`;
      th.style.transform = `translateY(${(scrollTop / (scrollHeight - clientHeight)) * (track - h)}px)`;
      th.style.opacity = '1';
    };
    draw();
    sc.addEventListener('scroll', draw, { passive: true });
    const ro = new ResizeObserver(draw);
    ro.observe(sc);
    // The content too: another page of the game is longer or shorter without the scroller's own box changing.
    for (const child of Array.from(sc.children)) ro.observe(child);
    return () => {
      sc.removeEventListener('scroll', draw);
      ro.disconnect();
    };
  }, [scrollRef]);

  return createPortal(
    <div
      className="fixed inset-0 z-1000 flex items-end justify-center sm:items-center sm:p-6"
      // The page behind is locked, so a wheel over the dimmed area scrolls the sheet.
      onWheel={(e) => {
        const sc = scrollRef.current;
        if (sc && !panelRef.current!.contains(e.target as Node)) sc.scrollBy({ top: e.deltaY });
      }}
    >
      <Backdrop onClick={animClose} />
      <div
        ref={(el) => {
          ref.current = el;
          panelRef.current = el;
        }}
        // A link that leaves the page (not one opening a new tab) lets the page go first, so Back finds the list's scroll.
        onClickCapture={(e) => {
          if ((e.target as HTMLElement).closest('a[href]:not([target="_blank"])')) releaseScrollLock();
        }}
        onTransitionEnd={onTransitionEnd}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={`About ${name}`}
        tabIndex={-1}
        className="relative flex max-h-[88dvh] w-full animate-sheet-up flex-col overflow-hidden rounded-t-panel border border-border bg-surface shadow-(--shadow-dialog) outline-none sm:max-w-160 sm:animate-pop-in sm:rounded-panel"
      >
        {/* Before the ✕ it's drawn to the left of, so Tab meets them as they're read. */}
        {action}
        <button type="button" className={closeClass} aria-label="Close" onClick={animClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        <div
          ref={scrollRef}
          data-sheet-scroll
          data-swipe-box
          className="flex min-h-0 flex-1 scrollbar-none flex-col overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden"
        >
          <TintedHeader grab edge={imgEdge} className="relative flex shrink-0 flex-col gap-3 p-5 pt-6 sm:gap-4">
            <div
              className="absolute top-2 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-black/25 sm:hidden"
              aria-hidden="true"
            />
            <div
              key={name}
              className={`flex items-stretch gap-4 [--corner-art:88px] sm:[--corner-art:112px] ${slideClass(turn)}`}
            >
              {img && (
                <div className="relative w-(--corner-art) flex-none">
                  <img
                    src={img}
                    alt={`${name} box art`}
                    data-lint-ok="buried: Jess 2026-12-22 approved the page dots sitting over the box art, as the awards sticker does"
                    className={`${cornerArtClass} size-full! min-h-(--corner-art) border-0! shadow-none!`}
                  />
                  {artEdit}
                </div>
              )}
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
                <TitleRow name={name} tag={tag} reserve={action ? 'w-19' : 'w-9'} />
                <FactPills players={players} dur={dur} difficulty={difficulty} />
                <KeywordsLine lead={lead} kw={kw} />
              </div>
            </div>
            {heroControls}
          </TintedHeader>
          <div key={name} className={`flex flex-col gap-3 p-5 ${slideClass(turn)}`}>
            <div className="empty:hidden">{extra}</div>
            <p className="text-[14px] leading-[1.56] text-text2">{short}</p>
            <div className="[&>.detail-section]:mb-3 [&>.detail-section:last-child]:mb-0">
              <GameDetail sections={detail ?? []} />
              <AwardsSection awards={awards} />
              {children}
            </div>
          </div>
          {foot && (
            <div
              data-sheet-foot
              className="sticky bottom-0 mt-auto bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-7 before:bg-linear-to-b before:from-transparent before:to-surface before:content-['']"
            >
              {foot}
            </div>
          )}
        </div>
        <div ref={trackRef} className="pointer-events-none absolute top-5 right-1 bottom-5 w-1" aria-hidden="true">
          <div ref={thumbRef} className="absolute inset-x-0 rounded-full bg-text3/50 opacity-0 transition-opacity" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
