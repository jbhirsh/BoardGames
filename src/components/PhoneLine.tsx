import type { ReactNode } from 'react';
import type { Award } from '../data/types';
import { onBackgroundTap } from '../utils/backgroundTap';
import { ListBadge } from './AwardsBadge';
import { FlipCover } from './GlidingResults';
import { glidingLineClass } from './sharedClasses';

interface Props {
  /** The anchor a hero cover leads to. */
  id: string;
  img?: string;
  /** The owner's pencil, over the art's corner. */
  edit?: ReactNode;
  /** Controls over the art (a game's version pager). */
  artOverlay?: ReactNode;
  name: string;
  /** h4 under group headings, h3 flat, h2 without section heading (poll): no skipped levels. */
  headingLevel: 2 | 3 | 4;
  /** Players, time and the like, one short line under the name. */
  meta: ReactNode;
  /** A collection game's honours: its trophy or rosette sits on the art's top left. */
  awards?: Award[];
  /** From 600px, the short description gets its own column. */
  short?: string;
  /** One line of keyword pills under the meta line (KeywordRow tiny). */
  tags?: ReactNode;
  /** Buttons at the right, one above another: Play, or a wishlist entry's vote and page link. */
  action?: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  /** The line's pop-up, while it is open. */
  children?: ReactNode;
  /** Data attributes for tests and the vote code to find an entry by. */
  data?: Record<`data-${string}`, string>;
}

/**
 * A phone list game (also wishlist): art, name, players and time, vote; row ≥72px.
 * Tapping opens its pop-up; the name button serves keyboards and jump focus.
 */
// Art or matte, 80px: title, meta and pills spread over it.
const artClass = 'block size-20 shrink-0 rounded-control border border-border object-contain';

export default function PhoneLine({
  id,
  img,
  edit,
  artOverlay,
  name,
  headingLevel,
  meta,
  action,
  awards,
  tags,
  short,
  isOpen,
  onToggle,
  children,
  data,
}: Props) {
  const Heading = `h${headingLevel}` as const;
  return (
    <li
      id={id}
      className={`line group/line scroll-mt-[calc(var(--thead-top,91px)+16px)] border-border [&+&]:border-t ${glidingLineClass} ${isOpen ? 'open' : ''}`}
      {...data}
    >
      <div
        role="presentation"
        onClick={onBackgroundTap(onToggle)}
        className="relative flex min-h-18 cursor-pointer items-center gap-3 py-2.5 pr-3 pl-4 group-first/line:pt-4 group-[.jump-arrive]/line:animate-row-arrive max-xs:gap-2 max-xs:pl-3.5"
      >
        <span className="group/art relative z-10 shrink-0">
          {img ? (
            <FlipCover>
              <img
                className={`line-art ${artClass} bg-art-matte filter-(--art-dim)`}
                src={img}
                alt=""
                loading="lazy"
                data-lint-ok="buried: Jess 2026-12-22 accepted the page dots sitting over a list row's picture, as they do on a card"
              />
            </FlipCover>
          ) : (
            <span className={`line-art line-art--none ${artClass} bg-bg2`} aria-hidden="true" />
          )}
          <ListBadge itemName={name} awards={awards} onOpen={onToggle} />
          {edit}
          {artOverlay}
        </span>
        {/* A container, so a narrow line can drop the word "players". */}
        <div
          className={`@container min-w-0 flex-1 ${tags ? 'flex flex-col justify-between self-stretch' : 'self-center'}`}
        >
          <Heading className="text-[16px] leading-tight font-bold tracking-[-0.2px] wrap-anywhere text-dark">
            {/* The keyboard and screen reader control; taps elsewhere open too. */}
            <button
              type="button"
              className="relative cursor-pointer text-left after:absolute after:-inset-x-3 after:inset-y-[min(-12px,calc(50%-22px))] after:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
              data-focus-target="item"
              aria-haspopup="dialog"
              aria-expanded={isOpen}
              aria-label={`More about ${name}`}
              onClick={onToggle}
            >
              {name}
            </button>
          </Heading>
          <p className="line-meta mt-0.75 text-[12px] leading-[1.35] text-text2">{meta}</p>
          {tags}
        </div>
        {short && (
          <p className="line-clamp-3 hidden w-2/5 shrink-0 text-[14px] leading-[1.45] text-text2 min-[600px]:block">
            {short}
          </p>
        )}
        {action && (
          <span className="relative z-10 flex flex-none flex-col items-center justify-center gap-2 self-stretch">
            {action}
          </span>
        )}
      </div>
      {children}
    </li>
  );
}
