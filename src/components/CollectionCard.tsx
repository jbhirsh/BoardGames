import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Award, KeywordId } from '../data/types';
import type { PagerControls } from '../hooks/useVersionPager';
import KeywordRow from './KeywordRow';
import { FlipCover } from './GlidingResults';
import { withCover } from './growPopup';
import { reopening } from '../client/popupReopen';
import { NameWithTag } from './KindTag';
import AwardsBadge from './AwardsBadge';
import { onBackgroundTap } from '../utils/backgroundTap';
import ArtPager from './ArtPager';
import CardEditButton from './CardEditButton';
import { UserIcon, ClockIcon } from './Icons';
import type { EditTarget } from '../utils/editTarget';
import {
  cardActionsClass,
  cardArtLayoutClass,
  cardAwardCornerClass,
  cardBodyClass,
  cardBodyFooterClass,
  cardFooterActionsClass,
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
  glideLayerClass,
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
  /** The difficulty meter, or nothing where the game has none to show. */
  difficulty?: ReactNode;
  keywords: readonly KeywordId[];
  /** The picture's address; none leaves its place empty rather than a broken image. */
  art?: string;
  awards?: Award[];
  /** The picture's pages; none for a card with one (a friend's added game). */
  pager?: PagerControls;
  /** The owner's pencil target; none for friends' added games. */
  editTarget?: () => EditTarget;
  /** The short description, whose last word shares a line with the card's tap button. */
  short: string;
  /** The row under the description (Play, heart, calendar); none without actions. */
  actions?: ReactNode;
  /** The actions are the card's footer: full width, at its foot. */
  footerActions?: boolean;
  /** The pop-up while open; games with nothing more (friends' adds) open nothing. */
  popup?: (close: () => void) => ReactNode;
  /** Extra attributes of the root (a test id). */
  rootProps?: Record<string, string>;
}

/** The sizes a name steps down through, on the type scale, only when it would need a third line. */
const NAME_SIZES = ['text-[16px]!', 'text-[14px]!', 'text-[12px]!'];

/**
 * The one card for collection and wishlist: art left, trophy, four subgrid rows aligning
 * heads and footers. Background taps open the pop-up (onBackgroundTap); the description
 * button serves keyboards.
 */
export default function CollectionCard({
  anchor,
  className = '',
  Heading = 'h3',
  name,
  tag,
  players,
  dur,
  difficulty,
  keywords,
  art,
  awards,
  pager,
  editTarget,
  short,
  actions,
  footerActions,
  popup,
  rootProps,
}: Props) {
  // Open at once where Back from this game's History asks for it.
  const [moreOpen, setMoreOpen] = useState(() => reopening()?.anchor === anchor);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Names start at 16px, shrinking until they fit two lines.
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
    // Names measured in fallback fonts are re-measured, as subgrid sizes may not change for the observer.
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
      className={`game-card relative ${glideLayerClass} ${popup ? 'cursor-pointer' : ''} ${className} ${cardClass}`}
      role="presentation"
      onClick={popup ? onBackgroundTap(() => withCover(() => setMoreOpen(true), anchor)) : undefined}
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
            {difficulty}
          </div>
          <KeywordRow spread keywords={keywords} className="relative z-10" />
        </div>
        <div className={cardArtLayoutClass}>
          {art ? (
            <FlipCover>
              <img
                src={art}
                alt={`${name} box art`}
                data-lint-ok="buried: Jess 2026-12-22 approved the page dots sitting over the box art, as the awards sticker does"
                className={`${cornerArtClass} ${awarded ? 'outline-2 -outline-offset-2 outline-gold' : ''}`}
                loading="lazy"
              />
            </FlipCover>
          ) : (
            <span className={`${cornerArtClass} block`} aria-hidden="true" />
          )}
          {/* The picture pages: halves, dots and swipe move between the game and its contents. */}
          {pager && <ArtPager pager={pager} />}
          <span
            className={cardAwardCornerClass}
            data-lint-ok="overlapping: Jess 2026-12-21 approved the gold awards sticker sitting over the cover's two halves, as the dots do; tap-area: the same exception"
          >
            <AwardsBadge itemName={name} awards={awarded ? awards : undefined} sticker iconOnly />
          </span>
          {editTarget && <CardEditButton name={name} target={editTarget} />}
        </div>
      </div>
      <div className={`${cardBodyClass} ${footerActions ? cardBodyFooterClass : 'flex flex-col pb-3'}`}>
        <p className={cardDescClass}>
          {shortLead} {shortTail}
          {/* The keyboard and screen reader control; background taps open too. */}
          {popup && (
            <button
              type="button"
              className="cursor-pointer focus-visible:outline-2 focus-visible:outline-blue"
              aria-haspopup="dialog"
              onClick={() => withCover(() => setMoreOpen(true), anchor)}
            >
              <span className="sr-only">More about {name}</span>
            </button>
          )}
        </p>
        {actions && <span className={footerActions ? cardFooterActionsClass : cardActionsClass}>{actions}</span>}
      </div>
      {popup && moreOpen && popup(() => withCover(() => setMoreOpen(false)))}
    </div>
  );
}
