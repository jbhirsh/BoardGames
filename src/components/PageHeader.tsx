import { NameWithTag } from './KindTag';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import type { Game } from '../data/types';
import TintedHeader from './TintedHeader';
import { pageDescClass, pageHeaderClass, pageHeaderTightClass, pageTitleClass } from './sharedClasses';
import { present } from '../../shared/must.ts';

interface Props {
  /** The page's heading. */
  title: string;
  /** The line under it. */
  desc: ReactNode;
  /** The title-row game art, or `true` for its grey loading box. */
  art?: Pick<Game, 'img' | 'name' | 'imgEdge'> | boolean;
  /**
   * The loading stand-in (RouteFallback): grey bars, hidden from screen
   * readers, with a status.
   */
  loading?: boolean;
  /**
   * Centers title and line (≤440px) under Back, for one-panel pages
   * (sign-in).
   */
  narrow?: boolean;
  /** A card follows (the setup card): the header keeps the card's own 16px from it, not a section's 32px. */
  tight?: boolean;
  /**
   * Stacks and centers: large art, title, line, children (wishlist
   * pages).
   */
  stacked?: boolean;
  /** A control on the art's corner (the owner's pencil), which the art then wraps in a positioned box. */
  artCorner?: ReactNode;
  /** A word to the right of the title (KindTag: expansion, version). */
  titleTag?: ReactNode;
  /**
   * FactPills and KeywordsLine. On phones pills sit beside square art,
   * from sm up under the line. Keywords always take a line of their own.
   */
  pills?: ReactNode;
  keywords?: ReactNode;
  /** The version pager's strip: above buttons on phones, at the foot wide. */
  controls?: ReactNode;
  /** A full-width panel between the title row and the buttons (the table picker). */
  between?: ReactNode;
  /** The buttons beside the title. */
  children?: ReactNode;
}

/**
 * Sub-pages' header under Back (PageFrame): art, name, line, buttons; the
 * loading fallback matches.
 */
// Art 64px wide (80px from sm), stretching and cropping to the text's height.
const artFrameClass = 'group/art relative min-h-16 w-16 shrink-0 self-stretch sm:min-h-20 sm:w-20';
const artClass =
  'rules-box-art absolute inset-0 size-full rounded-control border border-border bg-art-matte object-cover filter-(--art-dim)';
/** From sm:, a square as tall as the text column (at least 128px): the column's ref, and the art's side. */
function useColumnSizedArt(gameHeader: boolean) {
  const infoRef = useRef<HTMLDivElement>(null);
  const [artSize, setArtSize] = useState(128);
  useLayoutEffect(() => {
    const info = infoRef.current;
    if (!gameHeader || !info) return;
    const fit = () => setArtSize(Math.max(128, Math.round(info.offsetHeight)));
    fit();
    // Resizing inside the observer loops (art resizes the watched row), so next frame.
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
  return [infoRef, artSize] as const;
}

/** On phones, a square as tall as title, line and facts (88-128px): the art box's ref. */
function useRowSizedArt(gameHeader: boolean, art: Props['art']) {
  const artRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = artRef.current;
    if (!gameHeader || !box) return;
    // Wrapping depends on art width, so results varied with measure timing. Trying 128px down
    // picks the largest.
    const header = present(box.closest('header'));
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
  return artRef;
}

/** The box art, or its grey square while there's none, with what sits in its corner. */
function HeaderArt({
  art,
  loading,
  stacked,
  gameHeader,
  boxRef,
  size,
  corner,
}: {
  art: Exclude<Props['art'], false | undefined>;
  loading: boolean;
  stacked: boolean;
  gameHeader: boolean;
  boxRef: Ref<HTMLDivElement>;
  size: number;
  corner: Props['artCorner'];
}) {
  return (
    <div
      className={
        stacked
          ? 'group/art relative shrink-0'
          : gameHeader
            ? 'group/art relative col-start-1 row-span-3 row-start-1 min-h-22 shrink-0 self-stretch sm:size-(--art) sm:self-center'
            : artFrameClass
      }
      ref={boxRef}
      style={gameHeader ? ({ '--art': `${size}px` } as CSSProperties) : undefined}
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
      {corner}
    </div>
  );
}

/** The title, its line, and a game's facts under them. */
function HeaderText({
  title,
  titleTag,
  desc,
  gameHeader,
  pills,
}: Pick<Props, 'title' | 'titleTag' | 'desc' | 'pills'> & { gameHeader: boolean }) {
  return (
    <>
      <div className={gameHeader ? 'max-sm:col-start-2 max-sm:row-start-1' : undefined}>
        <h1 className={gameHeader ? `${pageTitleClass} mb-0! sm:[text-box:trim-both_cap_alphabetic]` : pageTitleClass}>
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
      {pills && <div className="mt-2 max-sm:col-start-2 max-sm:row-start-3 max-sm:mt-0 max-sm:self-end">{pills}</div>}
    </>
  );
}

/** Game header art: a top square on phones; fills from 769px. */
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
  const [infoRef, artSize] = useColumnSizedArt(gameHeader);
  const artRef = useRowSizedArt(gameHeader, art);
  return (
    // Loading, everything pulses grey, restyling the same parts the page
    // draws.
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
      {/*
       * On phones art and title share a line, buttons below, so descriptions
       * don't wrap per word.
       */}
      <TintedHeader
        edge={edge}
        fadeInto="var(--color-bg)"
        matte={false}
        className={`rules-title-row relative ${gameHeader ? 'grid grid-cols-[var(--art-col,88px)_minmax(0,1fr)] gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:items-center sm:gap-5' : 'flex'} ${edge ? 'rounded-panel p-4 sm:p-5' : ''} ${stacked ? 'flex-col items-center gap-4 text-center' : gameHeader ? '' : 'flex-wrap items-start gap-4 sm:items-center sm:gap-5'} ${narrow ? 'mx-auto max-w-110' : ''}`}
        aria-hidden={loading || undefined}
      >
        {art && (
          <HeaderArt
            art={art}
            loading={loading}
            stacked={stacked}
            gameHeader={gameHeader}
            boxRef={artRef}
            size={artSize}
            corner={artCorner}
          />
        )}
        <div
          ref={infoRef}
          className={`rules-title-info min-w-0 ${stacked ? 'w-full' : gameHeader ? 'max-sm:contents sm:flex sm:min-h-32 sm:min-w-48 sm:flex-[1_1_12rem] sm:flex-col sm:justify-between sm:gap-3 sm:*:m-0!' : 'flex-[1_1_calc(100%-80px)] sm:min-w-48 sm:flex-[1_1_12rem]'}`}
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
            <HeaderText title={title} titleTag={titleTag} desc={desc} gameHeader={gameHeader} pills={pills} />
          )}
        </div>
        {keywords && !loading && (
          // A line of their own: under the art and the text, and from sm: under the buttons beside them too.
          <div className="empty:hidden max-sm:col-span-2 max-sm:row-start-4 max-sm:-mx-4 sm:order-1 sm:w-full">
            {keywords}
          </div>
        )}
        {between}
        {gameHeader ? <div className="max-sm:col-span-2 max-sm:row-start-6 sm:contents">{children}</div> : children}
        {controls && (
          // The pager's strip: above phone buttons, under wide keywords, covering no chips.
          <div className="relative col-span-full h-9 max-sm:row-start-5 sm:order-2 sm:-mt-2 sm:w-full">{controls}</div>
        )}
      </TintedHeader>
    </header>
  );
}
