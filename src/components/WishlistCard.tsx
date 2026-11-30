import { memo, useId, useState } from 'react';
import type { WishlistItem } from '../data/types';
import { shortDesc } from '../utils/shortDesc';
import { useFilterDispatch, useItemFilter } from '../context/useFilter';
import { sortedKw } from '../utils/filterGames';
import { UserIcon, ClockIcon } from './Icons';
import KeywordPill from './KeywordPill';
import WishlistLinks from './WishlistLinks';
import AwardsBadge from './AwardsBadge';
import VoteButton from './VoteButton';
import AdminItemControls from './AdminItemControls';
import ExpansionTag from './ExpansionTag';
import DifficultyMeta from './DifficultyMeta';
import { wishAnchor } from '../utils/heroCovers';
import { useNarrow } from '../hooks/useNarrow';
import { useAuth } from '../context/useAuth';
import {
  cardBodyClass,
  cardClass,
  cardDescClass,
  cardFootClass,
  cardFootEndClass,
  cardHeadClass,
  cardMetaClass,
  cardMoreClass,
  cardNameClass,
  cornerArtClass,
  cornerClass,
  creditClass,
  metaClass,
  stickerClass,
  stickerHeadClass,
  tagsClass,
} from './sharedClasses';

interface Props {
  item: WishlistItem;
  voteCount: number;
  voted: boolean;
  /** Called with the entry's id, so one callback serves every card. */
  onVote: (id: string) => void;
  disabled?: boolean;
  /** h4 under a group heading, h3 in a flat list, so heading levels never skip. */
  headingLevel?: 3 | 4;
}

/**
 * A wishlist entry in the grid: the collection's card, with a vote and buy
 * links where Rules would be. Its award pill sits on its box art, or leads
 * its tags when it has none (#324). The footer is one row: the owner's
 * pencil and bin, then Vote and the links, Vote showing just its heart and
 * count on a footer too narrow for all five (the owner's). Memoized: a filter change that
 * leaves this entry as it was doesn't redraw it.
 */
export default memo(WishlistCard);

function WishlistCard({ item, voteCount, voted, onVote, disabled, headingLevel = 4 }: Props) {
  const { lit } = useItemFilter();
  const dispatch = useFilterDispatch();
  const Heading = headingLevel === 3 ? 'h3' : 'h4';
  // The card opens on its one line, BoardGameGeek's summary or else the
  // description's first sentence, as the list row does, and More shows the
  // description.
  const [moreOpen, setMoreOpen] = useState(false);
  const descId = useId();
  const short = item.short ?? shortDesc(item.desc);
  const hasMore = short !== item.desc.trim();
  // The head's text keeps clear of the box art in its corner, where there is art.
  const clear = item.img ? 'pr-(--corner-clear)' : '';
  const awarded = (item.awards?.length ?? 0) > 0;
  // The owner's footer also holds the box, pencil and bin. Its one row
  // needs: three 32px buttons and their two 6px gaps (108px), the footer's 8px
  // gap, a full Vote (its reserve for "Voted · 24" is about 109px) and the
  // links with their gaps (about 80px): about 305px. The row before the box
  // button (two buttons, 70px) needed about 267px and turned Vote small at
  // 290px, 23px of slack; the same slack on 305px is 328px. So on a footer of
  // 328px or less (a card up to 364px: its 18px padding each side, the
  // 4-column desktop's included) Vote turns small, as on a phone's line, and
  // the owner's buttons are drawn 28px and 4px apart (compact) from `sm` up:
  // at the narrowest 4-column card the row measured 4px over its 252px, with
  // Vote small. A visitor's footer fits a full Vote on any card.
  const { admin } = useAuth();
  const [footNarrow, footRef] = useNarrow(328);

  return (
    <div
      id={wishAnchor(item.id)}
      className={`game-card wish-card ${cardClass}`}
      data-testid="wishlist-item"
      data-item-id={item.id}
    >
      <div className={`${cardHeadClass} ${item.img ? '' : 'no-art'} ${item.img && awarded ? stickerHeadClass : ''}`}>
        <Heading className={`${cardNameClass} ${clear}`} tabIndex={-1} data-focus-target="item">
          {item.name}
        </Heading>
        <div className={`${cardMetaClass} ${clear}`}>
          {item.players && (
            <span className={metaClass}>
              <UserIcon /> {item.players}
            </span>
          )}
          {item.dur && (
            <span className={metaClass}>
              <ClockIcon /> {item.dur}
            </span>
          )}
          <DifficultyMeta item={item} />
        </div>
        {item.expands && (
          <p className={`pt-2 ${clear}`}>
            <ExpansionTag base={item.expands} />
          </p>
        )}
        {/* With no art to sit on, the award pill leads the tags, even when there are none. */}
        {(item.kw.length > 0 || (!item.img && awarded)) && (
          <div className={`${tagsClass} pt-2 ${clear}`}>
            {!item.img && <AwardsBadge itemName={item.name} awards={item.awards} />}
            {sortedKw(item.kw).map((kw) => (
              <KeywordPill
                key={kw}
                keyword={kw}
                active={lit.has(kw)}
                onClick={() => dispatch({ type: 'TOGGLE_KEYWORD', payload: kw })}
              />
            ))}
          </div>
        )}
        {item.img && (
          <div className={cornerClass}>
            <img src={item.img} alt={`${item.name} box art`} className={cornerArtClass} loading="lazy" />
            <div className={stickerClass}>
              <AwardsBadge itemName={item.name} awards={item.awards} sticker />
            </div>
          </div>
        )}
      </div>
      <div className={cardBodyClass}>
        <p className={cardDescClass} id={descId}>
          {moreOpen || !hasMore ? item.desc : short}
          {hasMore && (
            <>
              {' '}
              <button
                type="button"
                className={cardMoreClass}
                aria-expanded={moreOpen}
                aria-controls={descId}
                aria-label={`${moreOpen ? 'Less' : 'More'} about ${item.name}`}
                onClick={() => setMoreOpen((o) => !o)}
              >
                {moreOpen ? 'Less' : 'More'}
              </button>
            </>
          )}
        </p>
        {item.suggestedBy && <p className={`${creditClass} mt-2`}>Suggested by {item.suggestedBy}</p>}
      </div>
      <div className={cardFootClass} ref={footRef}>
        <AdminItemControls item={item} compact={footNarrow} />
        <div className={cardFootEndClass}>
          <VoteButton
            itemName={item.name}
            voteCount={voteCount}
            voted={voted}
            onClick={() => onVote(item.id)}
            disabled={disabled}
            small={admin && footNarrow}
          />
          <WishlistLinks item={item} />
        </div>
      </div>
    </div>
  );
}
