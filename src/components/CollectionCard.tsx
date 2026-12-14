import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Award, KeywordId } from '../data/types';
import type { PagerControls } from '../hooks/useVersionPager';
import KeywordRow from './KeywordRow';
import { NameWithTag } from './KindTag';
import AwardsBadge from './AwardsBadge';
import { onBackgroundTap } from '../utils/backgroundTap';
import ArtPager from './ArtPager';
import CardEditButton from './CardEditButton';
import { UserIcon, ClockIcon } from './Icons';
import { VoteCount } from './VoteHeart';
import type { EditTarget } from '../utils/editTarget';
import {
  cardActionsClass,
  cardArtLayoutClass,
  cardAwardCornerClass,
  cardBodyClass,
  cardClass,
  cardDescClass,
  cardHeadClass,
  cardHeadLayoutClass,
  cardInfoLayoutClass,
  cardMetaClass,
  cardNameClass,
  cardTitleLayoutClass,
  cornerArtClass,
  metaClass,
} from './sharedClasses';

interface Props {
  /** The card's anchor id, where the hero's cover for it leads. */
  anchor: string;
  /** Extra classes on the card (a wishlist entry's `wish-card`). */
  className?: string;
  /** h3 in the collection, h4 under a group heading, h2 on a page with none (the poll). */
  Heading?: 'h2' | 'h3' | 'h4';
  name: string;
  /** Sits on the end of the name's last line (a sub-game's kind tag). */
  tag?: ReactNode;
  players?: string;
  dur?: string;
  /** A wishlist game's votes, shown after its time. */
  votes?: number;
  /** The difficulty meter, or nothing where the game has none to show. */
  difficulty?: ReactNode;
  keywords: readonly KeywordId[];
  /** The picture's address; none leaves its place empty rather than a broken image. */
  art?: string;
  awards?: Award[];
  pager: PagerControls;
  editTarget: () => EditTarget;
  /** The short description, whose last word shares a line with the card's tap button. */
  short: string;
  /** The row under the description at the right (Play, the vote heart, the calendar); none for a card with no actions. */
  actions?: ReactNode;
  /** The card's pop-up, drawn while it is open. */
  popup: (close: () => void) => ReactNode;
  /** Extra attributes of the root (a test id). */
  rootProps?: Record<string, string>;
}

/** The sizes a name steps down through, on the type scale, only when it would need a third line. */
const NAME_SIZES = ['text-[16px]!', 'text-[14px]!', 'text-[12px]!'];

/**
 * The one card of the collection and the wishlist (GameCard and WishlistCard
 * only say what differs: their data, the row under the description, their
 * pop-up). Its picture is on the left at every width, with the trophy on its
 * top-left corner. The card spans
 * four subgrid rows of the grid (sharedClasses.ts' cardClass), so heads and
 * footers line up across a row. A tap on the card anywhere but a control
 * opens its pop-up (onBackgroundTap); the description's button is the keyboard's way in.
 */
export default function CollectionCard({
  anchor,
  className = '',
  Heading = 'h3',
  name,
  tag,
  players,
  dur,
  votes = 0,
  difficulty,
  keywords,
  art,
  awards,
  pager,
  editTarget,
  short,
  actions,
  popup,
  rootProps,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Every name starts at 16px and may take two lines; one that would need a third takes the next size down until it fits in two.
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const fit = () => {
      el.classList.remove(...NAME_SIZES);
      const tooTall = () => {
        const line = parseFloat(getComputedStyle(el).lineHeight);
        return line > 0 && el.scrollHeight > line * 2.5;
      };
      for (const size of NAME_SIZES) {
        if (!tooTall()) break;
        el.classList.remove(...NAME_SIZES);
        el.classList.add(size);
      }
    };
    fit();
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    ro.observe(el);
    // A name measured in the fallback font is measured again once the real one is in: its box may not change size (the card's rows are a subgrid), so the observer never sees it.
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [name]);
  const words = short.split(' ');
  const shortTail = words.pop() ?? '';
  const shortLead = words.join(' ');
  const awarded = !!awards?.length;

  return (
    <div
      id={anchor}
      className={`game-card relative cursor-pointer ${className} ${cardClass}`}
      role="presentation"
      onClick={onBackgroundTap(() => setMoreOpen(true))}
      {...rootProps}
    >
      <div className={`${cardHeadClass} ${cardHeadLayoutClass}`}>
        {/* The name tops the head and the picture sits beside it. The name, meta and keywords run in the column right of the picture at every width. */}
        <Heading
          ref={titleRef}
          className={`${cardNameClass} ${cardTitleLayoutClass}`}
          tabIndex={-1}
          data-focus-target="item"
        >
          <NameWithTag name={name} tag={tag} />
        </Heading>
        <div className={cardInfoLayoutClass}>
          <div className={cardMetaClass}>
            {players && (
              <span className={metaClass}>
                <UserIcon /> {players}
              </span>
            )}
            {dur && (
              <span className={metaClass}>
                <ClockIcon /> {dur}
              </span>
            )}
            <VoteCount count={votes} />
            {difficulty}
          </div>
          <KeywordRow spread keywords={keywords} className="relative z-10" />
        </div>
        <div className={cardArtLayoutClass}>
          {art ? (
            <img
              src={art}
              alt={`${name} box art`}
              className={`${cornerArtClass} ${awarded ? 'outline-2 -outline-offset-2 outline-gold' : ''}`}
              loading="lazy"
            />
          ) : (
            <span className={`${cornerArtClass} block`} aria-hidden="true" />
          )}
          {/* The picture is the pager: its right and left halves, its dots and a swipe move between the game and what is inside it. */}
          <ArtPager pager={pager} />
          <div className={cardAwardCornerClass}>
            <AwardsBadge itemName={name} awards={awarded ? awards : undefined} sticker iconOnly />
          </div>
          <CardEditButton name={name} target={editTarget} />
        </div>
      </div>
      <div className={cardBodyClass}>
        <p className={cardDescClass}>
          {shortLead} {shortTail}
          {/* The one control a keyboard and a screen reader meet; a tap anywhere else on the card opens it too (onBackgroundTap). */}
          <button
            type="button"
            className="cursor-pointer focus-visible:outline-2 focus-visible:outline-blue"
            aria-haspopup="dialog"
            onClick={() => setMoreOpen(true)}
          >
            <span className="sr-only">More about {name}</span>
          </button>
        </p>
        {actions && <span className={cardActionsClass}>{actions}</span>}
      </div>
      {moreOpen && popup(() => setMoreOpen(false))}
    </div>
  );
}
