import type { ReactNode } from 'react';
import type { Award } from '../data/types';
import { onBackgroundTap } from '../utils/backgroundTap';
import { ListBadge } from './AwardsBadge';

interface Props {
  /** The anchor a hero cover leads to. */
  id: string;
  img?: string;
  /** The owner's pencil, over the art's corner. */
  edit?: ReactNode;
  /** Controls over the art (a game's version pager). */
  artOverlay?: ReactNode;
  name: string;
  /** h4 under a group heading, h3 in a flat list, h2 on a page with no section heading (the poll), so heading levels never skip. */
  headingLevel: 2 | 3 | 4;
  /** A game on its way: its arrival calendar, on the top right corner of its Play arrow (alone where it has none). */
  badge?: ReactNode;
  /** Players, time and the like, one short line under the name. */
  meta: ReactNode;
  /** A collection game's honours: its trophy or rosette sits on the art's top left. */
  awards?: Award[];
  /** The short description: from 600px up, a column of its own between the line's text and its buttons, in the room a tablet's wider line leaves. */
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
 * One game on a phone's list (PhoneListView, and the wishlist's): its box
 * art, its name over a short line of players and time, a wishlist entry's
 * vote, in a row of 72px or more. A tap anywhere on the row but a control
 * opens its pop-up (onBackgroundTap): the name's button is the one a screen reader or
 * keyboard meets, named for the game, where a jump to the game hands focus.
 */
// The box art, or the matte where there is none, the same 80px on every line: the title, meta line and pills (when it has any) spread over its height.
const artClass = 'block size-20 shrink-0 rounded-control border border-border object-contain';

export default function PhoneLine({
  id,
  img,
  edit,
  artOverlay,
  name,
  headingLevel,
  badge,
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
      className={`line group/line scroll-mt-[calc(var(--thead-top,91px)+16px)] border-border [&+&]:border-t ${isOpen ? 'open' : ''}`}
      {...data}
    >
      <div
        role="presentation"
        onClick={onBackgroundTap(onToggle)}
        className="relative flex min-h-18 cursor-pointer items-center gap-3 px-3 py-2.5 group-[.jump-arrive]/line:animate-row-arrive max-xs:gap-2 max-xs:pl-2.5"
      >
        <span className="group/art relative z-10 shrink-0">
          {img ? (
            <img className={`line-art ${artClass} bg-art-matte filter-(--art-dim)`} src={img} alt="" loading="lazy" />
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
            {/* The line's one control, for a keyboard and a screen reader; a tap anywhere else on the line opens it too. */}
            <button
              type="button"
              className="relative cursor-pointer text-left after:absolute after:-inset-3 after:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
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
          <p className="line-clamp-3 hidden w-2/5 shrink-0 text-[12px] leading-[1.45] text-text2 min-[600px]:block">
            {short}
          </p>
        )}
        {(action || badge) && (
          <span className="relative z-10 flex flex-none flex-col items-center justify-center gap-1.5 self-stretch">
            {badge ? (
              <span className="relative inline-flex">
                {action}
                {badge}
              </span>
            ) : (
              action
            )}
          </span>
        )}
      </div>
      {children}
    </li>
  );
}
