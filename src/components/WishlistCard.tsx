import { memo } from 'react';
import type { WishlistItem } from '../data/types';
import { useWishEntry, type WishFamily } from '../hooks/useWishPager';
import { shortDesc } from '../utils/shortDesc';
import DifficultyMeta from './DifficultyMeta';
import WishPopup from './WishPopup';
import WishActions from './WishActions';
import CollectionCard from './CollectionCard';
import { fromWishlist } from '../utils/editTarget';
import { wishAnchor } from '../utils/heroCovers';

interface Props {
  /** The entry; a family's first page. */
  item: WishlistItem;
  /** The family it stands for, when it has more than one page. */
  family?: WishFamily;
  voteCount: number;
  voted: boolean;
  /** Called with the entry's id, so one callback serves every card. */
  onVote: (id: string) => void;
  disabled?: boolean;
  /** h4 under a group heading, h3 in a flat list, so heading levels never skip. */
  headingLevel?: 3 | 4;
}

/**
 * A wishlist entry in the grid: the collection's card (GameCard), with the
 * same head, keywords, trophy and pencil. Where a game has Play, the entry has
 * a very small empty vote heart (VoteHeart) and the small arrow to its own
 * page (WishPageLink), both floated to the right edge of the description's
 * last line. A tap on the card opens its pop-up (WishPopup). Memoized: a
 * filter change that leaves this entry as it was doesn't redraw it.
 */
export default memo(WishlistCard);

function WishlistCard({
  item: head,
  voteCount: headVotes,
  voted: headVoted,
  family,
  onVote,
  disabled,
  headingLevel = 4,
}: Props) {
  const { pager, item, voteCount, voted } = useWishEntry(head, headVotes, headVoted, family);
  return (
    <CollectionCard
      anchor={wishAnchor(head.id)}
      className="wish-card"
      Heading={headingLevel === 3 ? 'h3' : 'h4'}
      name={item.name}
      players={item.players}
      dur={item.dur}
      difficulty={<DifficultyMeta item={item} bars />}
      keywords={item.kw}
      votes={voteCount}
      art={item.img}
      awards={item.awards}
      pager={pager}
      editTarget={() => fromWishlist(item)}
      short={item.short ?? shortDesc(item.desc)}
      actions={
        <WishActions
          id={item.id}
          name={item.name}
          voteCount={voteCount}
          voted={voted}
          disabled={disabled}
          onVote={onVote}
        />
      }
      popup={(close) => (
        <WishPopup
          item={head}
          family={family}
          startAt={item.id}
          voteCount={headVotes}
          voted={headVoted}
          onVote={onVote}
          disabled={disabled}
          onClose={close}
        />
      )}
      rootProps={{ 'data-testid': 'wishlist-item', 'data-item-id': head.id }}
    />
  );
}
