import { NameWithTag } from './KindTag';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Game } from '../data/types';
import TintedHeader from './TintedHeader';
import { pageDescClass, pageHeaderClass, pageHeaderTightClass, pageTitleClass } from './sharedClasses';

interface Props {
  /** The page's heading. */
  title: string;
  /** The line under it. */
  desc: ReactNode;
  /**
   * The game whose box art leads the title row, or `true` for a grey box
   * the art's size, which is all the header shows of it while loading.
   */
  art?: Pick<Game, 'img' | 'name' | 'imgEdge'> | boolean;
  /**
   * Draws the header as the page's stand-in while its code loads
   * (RouteFallback): the heading and its line are grey bars the size of
   * their words, the row is hidden from screen readers, and a status says
   * the page is loading.
   */
  loading?: boolean;
  /**
   * Centres the title and its line in a column 440px at most, under the Back
   * link, for a page whose content is one narrow panel (the sign-in page).
   */
  narrow?: boolean;
  /** A card follows (the setup card): the header keeps the card's own 16px from it, not a section's 32px. */
  tight?: boolean;
  /**
   * Stacks the header and centres it: the box art large above the title,
   * its line under it, the children below (a wishlist game's page, whose
   * vote and links sit under its facts instead of beside the title).
   */
  stacked?: boolean;
  /** A control on the art's corner (the owner's pencil), which the art then wraps in a positioned box. */
  artCorner?: ReactNode;
  /** A word to the right of the title (KindTag: expansion, version). */
  titleTag?: ReactNode;
  /**
   * A game's players, time and difficulty (FactPills) and its keywords
   * (KeywordsLine): on a phone the art is a square, the title at its top, the
   * pills at its bottom, the keywords across the width, then the line and
   * the buttons; from sm up they stack under the line.
   */
  pills?: ReactNode;
  keywords?: ReactNode;
  /** The version pager's dots and arrows (PopupPager), in a strip of their own: above the buttons on a phone, at the header's foot wide. */
  controls?: ReactNode;
  /** A full-width panel between the title row and the buttons (the table picker). */
  between?: ReactNode;
  /** The buttons beside the title. */
  children?: ReactNode;
}

/**
 * The header of every sub-page, under the Back link its frame draws
 * (PageFrame): the game's box art, the page's name and a line under it, and
 * the page's buttons. The loading fallback draws the same header, so the page
 * drops in without moving.
 */
// The box art, 64px wide on a phone and 80px from sm up, at least that tall and
// as tall as the title and its line beside it where those are taller (its
// frame stretches to the row, the picture cropped to fill it).
const artFrameClass = 'group/art relative min-h-16 w-16 shrink-0 self-stretch sm:min-h-20 sm:w-20';
const artClass =
  'rules-box-art absolute inset-0 size-full rounded-control border border-border bg-art-matte object-cover filter-(--art-dim)';
/** A game header's art: on a phone a square from the top of its column, however tall the rows beside it grow; from 769px it fills its box. */
const gameArtClass =
  'rules-box-art absolute top-0 left-0 aspect-square w-full rounded-control border border-border bg-art-matte object-cover filter-(--art-dim) sm:inset-0 sm:aspect-auto sm:size-full';
const stackedArtClass =
  'rules-box-art size-40 shrink-0 rounded-control border border-border bg-art-matte object-cover filter-(--art-dim)';
// A loading page's words, in grey bars the length of the words to come.
const skeletonClass = 'skeleton-text rounded-md bg-bg3 box-decoration-clone text-transparent';

export default function PageHeader({
  title,
  desc,
  art,
  loading = false,
  narrow = false,
  tight = false,
  stacked = false,
  artCorner,
  titleTag,
  between,
  pills,
  keywords,
  controls,
  children,
}: Props) {
  const edge = typeof art === 'object' ? art.imgEdge : undefined;
  // A game's header (pills given) is a grid on a phone, its art a square.
  const gameHeader = pills !== undefined;
  // From sm: up the game's art is a square as tall as its text column, 128px at least: a title that wraps makes the column, and the art with it, taller.
  const infoRef = useRef<HTMLDivElement>(null);
  const [artSize, setArtSize] = useState(128);
  useLayoutEffect(() => {
    const info = infoRef.current;
    if (!gameHeader || !info) return;
    const fit = () => setArtSize(Math.max(128, Math.round(info.offsetHeight)));
    fit();
    // Resizing from inside the observer's own delivery is the loop the browser reports (the art's size changes the row it watches), so the next frame does it.
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    ro.observe(info);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [gameHeader]);
  // On a phone the art is a square the height of the title, line and facts beside it (88px at least, 128px at most): its box stretches to those rows, and its width follows.
  const artRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = artRef.current;
    if (!gameHeader || !box) return;
    // The text beside the art wraps to the width the art leaves it, so two sizes can each fit
    // their own rows (the President's description: 3 lines beside 120px, 4 beside 128px), and
    // which one a page got depended on when it was measured. Always trying 128px first and
    // stepping down gives the largest, every time.
    const header = box.closest('header')!;
    const fit = () => {
      let col = 128;
      for (;;) {
        header.style.setProperty('--art-col', `${col}px`);
        const rows = Math.max(88, Math.round(box.offsetHeight));
        if (rows >= col) break;
        col = rows;
      }
    };
    fit();
    // The column's width changes the rows' height, which this watches: the next frame again, as above.
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    ro.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [gameHeader, art]);
  return (
    // Loading, it all pulses in grey, the header restyling its parts so they
    // are the very ones the page draws.
    <header
      className={`${tight ? pageHeaderTightClass : pageHeaderClass} ${loading ? '[&_.rules-box-art]:bg-bg3 [&_.rules-title-row]:animate-fallback-pulse' : ''}`}
      aria-busy={loading || undefined}
      data-testid="page-header"
    >
      {loading && (
        <h1 className="sr-only">
          <span role="status">Loading…</span>
        </h1>
      )}
      {/* On a phone the art and the title share a line, the buttons wrapping
          under them, so the description isn't squeezed into a word a line. */}
      <TintedHeader
        edge={edge}
        fadeInto="var(--color-bg)"
        matte={false}
        className={`rules-title-row relative ${gameHeader ? 'grid grid-cols-[var(--art-col,88px)_minmax(0,1fr)] gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:items-center sm:gap-5' : 'flex'} ${edge ? 'rounded-panel p-4 sm:p-5' : ''} ${stacked ? 'flex-col items-center gap-4 text-center' : gameHeader ? '' : 'flex-wrap items-start gap-4 sm:items-center sm:gap-5'} ${narrow ? 'mx-auto max-w-110' : ''}`}
        aria-hidden={loading || undefined}
      >
        {art && (
          <div
            className={
              stacked
                ? 'group/art relative shrink-0'
                : gameHeader
                  ? 'group/art relative col-start-1 row-span-3 row-start-1 min-h-22 shrink-0 self-stretch sm:size-(--art) sm:self-center'
                  : artFrameClass
            }
            ref={artRef}
            style={gameHeader ? ({ '--art': `${artSize}px` } as CSSProperties) : undefined}
          >
            {loading || art === true || !art.img ? (
              <div className={stacked ? stackedArtClass : gameHeader ? gameArtClass : artClass} />
            ) : (
              <img
                src={art.img}
                alt={`${art.name} box art`}
                className={stacked ? stackedArtClass : gameHeader ? gameArtClass : artClass}
              />
            )}
            {artCorner}
          </div>
        )}
        <div
          ref={infoRef}
          className={`rules-title-info min-w-0 ${stacked ? 'w-full' : gameHeader ? 'max-sm:contents sm:flex sm:min-h-32 sm:min-w-48 sm:flex-[1_1_12rem] sm:flex-col sm:justify-between sm:*:m-0!' : 'flex-[1_1_calc(100%-80px)] sm:min-w-48 sm:flex-[1_1_12rem]'}`}
        >
          {loading ? (
            <>
              <div className={pageTitleClass}>
                <span className={skeletonClass}>{title}</span>
              </div>
              <div className={pageDescClass}>
                <span className={skeletonClass}>{desc}</span>
              </div>
            </>
          ) : (
            <>
              <div className={gameHeader ? 'max-sm:col-start-2 max-sm:row-start-1' : undefined}>
                <h1
                  className={
                    gameHeader ? `${pageTitleClass} mb-0! sm:[text-box:trim-both_cap_alphabetic]` : pageTitleClass
                  }
                >
                  <NameWithTag name={title} tag={titleTag} />
                </h1>
              </div>
              <p
                className={
                  gameHeader
                    ? `${pageDescClass} leading-[1.3]! max-sm:col-start-2 max-sm:row-start-2 sm:[text-box:trim-both_cap_alphabetic]`
                    : pageDescClass
                }
              >
                {desc}
              </p>
              {pills && (
                <div className="mt-2 max-sm:col-start-2 max-sm:row-start-3 max-sm:mt-0 max-sm:self-end">{pills}</div>
              )}
              {keywords && <div className="mt-1 max-sm:col-span-2 max-sm:row-start-4 max-sm:mt-0">{keywords}</div>}
            </>
          )}
        </div>
        {between}
        {gameHeader ? <div className="max-sm:col-span-2 max-sm:row-start-6 sm:contents">{children}</div> : children}
        {controls && (
          // The version dots and arrows (PopupPager) sit in a strip of their own: on a phone above the buttons, wide under the keywords, so neither covers a chip.
          <div className="relative col-span-full h-9 max-sm:row-start-5 sm:-mt-2 sm:w-full">{controls}</div>
        )}
      </TintedHeader>
    </header>
  );
}
