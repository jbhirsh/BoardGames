import { createPortal, flushSync } from 'react-dom';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  ViewTransition,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { Award, KeywordId } from '../data/types';
import type { Game } from '../data/types';
import { useSheetDismiss } from '../hooks/useSheetDismiss';
import { releaseScrollLock } from '../hooks/useScrollLock';
import { useBackCloses } from '../hooks/useBackCloses';
import { reopening } from '../client/popupReopen';
import Backdrop from './Backdrop';
import { dropShut, growPopup, isGrowing, isShutting, liftRow } from './growPopup';
import { rowSpot, turnTo } from './openPopup';
import GameDetail from './GameDetail';
import { AwardsSection } from './AwardsBadge';
import { FactPills, KeywordsLine } from './HeaderFacts';
import TintedHeader from './TintedHeader';
import { NameWithTag } from './KindTag';
import { cornerArtClass, tapTargetClass } from './sharedClasses';
import { present } from '../../shared/must.ts';

interface Props {
  id: string;
  /** The id of the row or card it opens from (`gameAnchor`, `wishAnchor`), which it grows out of. */
  anchor: string;
  name: string;
  img?: string;
  /** The art's edge colour, behind the cover band; the art matte without it. */
  imgEdge?: string;
  /** The owner's pencil on the art's top-right corner (CardEditButton, large). */
  artEdit?: ReactNode;
  /** The hero's PopupPager: nothing on the band (dots in footer), swipe turns pages. */
  heroControls?: ReactNode;
  /** Which way the page just turned (1 forward, -1 back, 0 none): the text slides in from that side. */
  turn?: number;
  players: string;
  dur?: string;
  /** The difficulty's bars (DifficultyMeta), where the game has them. */
  difficulty?: ReactNode;
  /** Lines under the meta: an expansion's base game, who suggested it. */
  extra?: ReactNode;
  /** "Expansion" leads the keywords. */
  expansion?: boolean;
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

/** The custom scroll indicator's gap from the sheet's top and bottom, and above the foot bar. */
const SCROLL_INSET = 20;
const SCROLL_GAP = 8;

/** The slide a turned page comes in with (a class literal each, so Tailwind finds them). */
const slideClass = (turn: number) => (turn > 0 ? 'animate-page-next' : turn < 0 ? 'animate-page-prev' : '');

/** A name longer than this steps down from 30px to 22px, so it wraps to fewer lines beside the art. */
const LONG_NAME = 16;

/** Name and tag beside the art; `reserve` keeps line one clear of corner buttons. */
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
 * The pop-up cards, rows and lines open: a phone bottom sheet, else a dialog. Escape, backdrop, X,
 * a swipe down and Back close it. It grows out of its cover and goes back (growPopup).
 */
export default function CardPopup({
  id,
  anchor,
  name,
  img,
  imgEdge,
  artEdit,
  heroControls,
  turn = 0,
  players,
  dur,
  difficulty,
  extra,
  expansion = false,
  tag,
  kw,
  short,
  detail,
  awards,
  children,
  foot,
  onClose: close,
}: Props) {
  // One close for one pop-up. Rows pass a toggle, and React holds a close while the opening runs.
  // A second one would open it again.
  const gone = useRef(false);
  // Only its own close moves it: anything else that takes it away starts no motion.
  const [leaving, setLeaving] = useState(false);
  const onClose = () => {
    if (gone.current) return;
    gone.current = true;
    // Drawn first: the way out is read from the last draw before it goes.
    flushSync(() => setLeaving(true));
    close();
  };
  const {
    modalRef: ref,
    panelRef,
    scrollRef,
    animClose,
    onTransitionEnd,
  } = useSheetDismiss(onClose, {
    grows: true,
  });
  // Back before its own close is drawn: React draws that at once, with no move.
  useBackCloses(panelRef, () => (gone.current ? dropShut(anchor) : onClose()));
  const [grew] = useState(() => isGrowing(anchor));
  // The icons draw as the pop-up opens, not on each page turned to. The name changes with the page.
  const [openedAs] = useState(name);
  const [turned, setTurned] = useState(false);
  if (!turned && name !== openedAs) setTurned(true);
  // Read before the pop-up is in the page, which locks it. One reopened by Back comes before
  // the page's scroll does. So it opens as with no row.
  const [spot, setSpot] = useState(() => (reopening() ? null : rowSpot(anchor)));
  useLayoutEffect(() => {
    const resize = () => setSpot(rowSpot(anchor));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [anchor]);
  const turns = spot !== null;
  useLayoutEffect(() => {
    if (!turns) return;
    turnTo(anchor);
    return () => turnTo(null);
  }, [anchor, turns]);
  // The row is lifted out only for the picture that has no pop-up over it.
  useLayoutEffect(() => {
    liftRow(anchor, false);
    return () => {
      if (isShutting(anchor)) liftRow(anchor, true);
    };
  }, [anchor]);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);

  // Native scrollbars would hit rounded corners, so a thin inset one is
  // drawn above the foot.
  useEffect(() => {
    const sc = present(scrollRef.current);
    const th = present(thumbRef.current);
    const tr = present(trackRef.current);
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

  const tiles = expansion || kw.length > 0;

  return createPortal(
    <>
      <div
        // Under the hero's row while that is turned, which sits under every sheet.
        className={`fixed inset-0 ${turns ? 'z-998' : 'z-1000'}`}
        // The page behind is locked, so a wheel over the dimmed area scrolls the sheet.
        onWheel={(e) => present(scrollRef.current).scrollBy({ top: e.deltaY })}
      >
        <Backdrop onClick={animClose} sharp={turns} />
      </div>
      <ViewTransition
        default="none"
        enter={grew ? 'sheet' : 'none'}
        exit={leaving ? 'sheet' : 'none'}
        onEnter={(t) => growPopup(t, anchor, true)}
        onExit={(t) => growPopup(t, anchor, false)}
      >
        {/* A screen's size, so the whole of the panel's way fits in its picture. Clicks pass to the backdrop. */}
        <div
          className="pointer-events-none fixed inset-0 z-1000 flex items-end justify-center sm:items-center sm:p-6"
          style={spot?.wide ? { alignItems: 'flex-start', paddingTop: spot.top } : undefined}
        >
          <div
            ref={(el) => {
              ref.current = el;
              panelRef.current = el;
            }}
            // A link leaving the page lets it go first, so Back finds the list's scroll.
            onClickCapture={(e) => {
              if ((e.target as HTMLElement).closest('a[href]:not([target="_blank"])')) releaseScrollLock();
            }}
            onTransitionEnd={onTransitionEnd}
            id={id}
            role="dialog"
            aria-modal="true"
            aria-label={`About ${name}`}
            tabIndex={-1}
            data-grow-panel={anchor}
            style={spot ? { maxHeight: spot.maxHeight } : undefined}
            className={`pointer-events-auto relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-panel border border-border bg-surface shadow-(--shadow-dialog) outline-none sm:max-w-160 sm:rounded-panel ${grew ? '' : 'animate-sheet-up sm:animate-pop-in'}`}
          >
            <button type="button" className={closeClass} aria-label="Close" onClick={animClose}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
            <div
              ref={scrollRef}
              data-sheet-scroll
              data-swipe-box
              className="flex min-h-0 flex-1 scrollbar-none flex-col overflow-y-auto overscroll-none [&::-webkit-scrollbar]:hidden"
            >
              <TintedHeader
                grab
                edge={imgEdge}
                // The band carries on above the header, where iOS's bounce at the top would show the sheet under it.
                className={`relative flex shrink-0 flex-col gap-3 p-5 pt-6 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-60 before:bg-(--band) before:content-[''] sm:gap-4 ${tiles ? 'pb-2' : ''}`}
              >
                <div
                  className="absolute top-2 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-black/25 sm:hidden"
                  aria-hidden="true"
                />
                <div key={name} className={`flex flex-col gap-3 sm:gap-4 ${slideClass(turn)}`}>
                  <div className="flex items-stretch gap-4 [--corner-art:88px] sm:[--corner-art:112px]">
                    {img && (
                      <div className="relative size-(--corner-art) flex-none self-center">
                        <img
                          src={img}
                          alt={`${name} box art`}
                          data-pop-cover
                          decoding="sync"
                          data-lint-ok="buried: Jess 2026-12-22 approved the page dots sitting over the box art, as the awards sticker does"
                          className={`${cornerArtClass} size-full! min-h-(--corner-art) border-0! shadow-none!`}
                        />
                        {artEdit}
                      </div>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
                      <TitleRow name={name} tag={tag} reserve="w-9" />
                      <FactPills players={players} dur={dur} difficulty={difficulty} />
                    </div>
                  </div>
                  {tiles && (
                    <div className="-mx-4 sm:mx-0">
                      <KeywordsLine expansion={expansion} kw={kw} draw={!turned} />
                    </div>
                  )}
                </div>
                {heroControls}
              </TintedHeader>
              <div key={name} className={`flex flex-col gap-3 p-5 ${tiles ? 'pt-3' : ''} ${slideClass(turn)}`}>
                <div className="empty:hidden">{extra}</div>
                <p className="text-[14px] leading-[1.56] text-text2 sm:pr-28">{short}</p>
                <div className="[&>.detail-section]:mb-3 [&>.detail-section:last-child]:mb-0 sm:[&>.detail-section>:is(p,div)]:pr-28">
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
              <div
                ref={thumbRef}
                className="absolute inset-x-0 rounded-full bg-text3/50 opacity-0 transition-opacity"
              />
            </div>
          </div>
        </div>
      </ViewTransition>
    </>,
    document.body,
  );
}
