import { memo } from 'react';
import CardEditButton from './CardEditButton';
import { fromWishlist } from '../utils/editTarget';
import type { WishlistItem } from '../data/types';
import { useWishEntry, type WishFamily } from '../hooks/useWishPager';
import ArtPager from './ArtPager';
import { shortDesc } from '../utils/shortDesc';
import { wishAnchor } from '../utils/heroCovers';
import PhoneLine from './PhoneLine';
import LineMeta from './LineMeta';
import DifficultyMeta from './DifficultyMeta';
import KeywordRow from './KeywordRow';
import WishPopup from './WishPopup';
import WishActions from './WishActions';

interface Props {
  /** The entry; a family's first page. */
  item: WishlistItem;
  /** The family it stands for, when it has more than one page. */
  family?: WishFamily;
  voteCount: number;
  voted: boolean;
  /** Called with the entry's id, as onToggle is, so one callback serves every line. */
  onVote: (id: string) => void;
  disabled?: boolean;
  isOpen: boolean;
  onToggle: (id: string) => void;
  headingLevel: 3 | 4;
}

/**
 * A wishlist entry on a phone's list: its players, time and difficulty
 * (LineMeta, as a collection game's line has them; the blurb's first
 * sentence for a suggestion BGG gave neither), its vote on the line,
 * compact, and under it the small arrow to the game's own page. A tap opens its pop-up (WishPopup), which shows the rest.
 * Memoized: a filter change that leaves this entry as it was doesn't redraw
 * it.
 */
export default memo(WishLine);

function WishLine({
  item: head,
  voteCount: headVotes,
  voted: headVoted,
  family,
  onVote,
  disabled,
  isOpen,
  onToggle,
  headingLevel,
}: Props) {
  const { pager, item, voteCount, voted } = useWishEntry(head, headVotes, headVoted, family);
  const close = () => onToggle(head.id);
  return (
    <PhoneLine
      id={wishAnchor(head.id)}
      img={item.img}
      artOverlay={<ArtPager pager={pager} />}
      edit={<CardEditButton name={item.name} target={() => fromWishlist(item)} />}
      name={item.name}
      headingLevel={headingLevel}
      meta={
        item.players || item.dur || voteCount > 0 ? (
          <LineMeta
            votes={voteCount}
            players={item.players}
            dur={item.dur}
            difficulty={<DifficultyMeta item={item} bars />}
          />
        ) : (
          (item.short ?? shortDesc(item.desc))
        )
      }
      awards={item.awards}
      short={item.short ?? shortDesc(item.desc)}
      tags={item.kw.length > 0 ? <KeywordRow tiny keywords={item.kw} className="mt-1" /> : undefined}
      action={
        <WishActions
          id={item.id}
          name={item.name}
          voteCount={voteCount}
          voted={voted}
          disabled={disabled}
          onVote={onVote}
        />
      }
      isOpen={isOpen}
      onToggle={close}
      data={{ 'data-testid': 'wishlist-item', 'data-item-id': head.id }}
    >
      {isOpen && (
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
    </PhoneLine>
  );
}
