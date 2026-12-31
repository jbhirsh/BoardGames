import { useContext } from 'react';
import type { WishlistItem } from '../data/types';
import { useWishEntry, type WishFamily } from '../hooks/useWishPager';
import PopupPager, { VersionDots } from './PopupPager';
import CardPopup from './CardPopup';
import CardEditButton from './CardEditButton';
import { fromWishlist } from '../utils/editTarget';
import DifficultyMeta from './DifficultyMeta';
import { wishAnchor } from '../utils/heroCovers';
import { useOwnedGames } from '../context/useGames';
import KindTag from './KindTag';
import { needsBase, withNeeds } from '../utils/wishNeeds';
import VoteButton from './VoteButton';
import WishPageLink from './WishPageLink';
import { VoteFailedNotice } from './VoteNotices';
import { VoteFailureContext } from '../context/voteFailureContextValue';
import { creditClass } from './sharedClasses';

interface Props {
  /** The entry; a family's first page. */
  item: WishlistItem;
  family?: WishFamily;
  /** The id of the page its card was on, to open on. */
  startAt?: string;
  voteCount: number;
  voted: boolean;
  /** Called with the entry's id. */
  onVote: (id: string) => void;
  disabled?: boolean;
  onClose: () => void;
}

/**
 * A wishlist entry's pop-up (CardPopup): description, base game, suggester, owner controls; pinned
 * vote and page arrow (Buy and Tutorial there).
 */
export default function WishPopup({
  item: head,
  family,
  startAt,
  voteCount: headVotes,
  voted: headVoted,
  onVote,
  disabled,
  onClose,
}: Props) {
  const { pager, item, voteCount, voted } = useWishEntry(head, headVotes, headVoted, family, startAt);
  const owned = useOwnedGames().some((g) => g.name === needsBase(item));
  const voteFailure = useContext(VoteFailureContext);
  return (
    <CardPopup
      id={`pop-${head.id}`}
      anchor={wishAnchor(head.id)}
      name={item.name}
      img={item.img}
      imgEdge={item.imgEdge}
      artEdit={<CardEditButton name={item.name} target={() => fromWishlist(item)} large />}
      heroControls={pager.pages > 1 && <PopupPager pager={pager} footDots />}
      tag={item.expands && family && <KindTag>{item.expandsKind ?? 'expansion'}</KindTag>}
      players={item.players}
      dur={item.dur}
      difficulty={<DifficultyMeta item={item} bars labelled />}
      extra={<>{item.suggestedBy && <p className={creditClass}>Suggested by {item.suggestedBy}</p>}</>}
      kw={item.kw}
      // Not said twice: a family's title has the Expansion tag already.
      expansion={!family && Boolean(needsBase(item))}
      short={withNeeds(item.desc, needsBase(item), owned)}
      detail={item.detail}
      awards={item.awards}
      foot={
        <>
          <VersionDots pager={pager} plain />
          <div ref={voteFailure?.popupRef} className="mb-3 empty:hidden">
            {voteFailure?.failed && <VoteFailedNotice onRetry={voteFailure.retry} />}
          </div>
          <div className="flex items-center justify-between gap-2">
            <VoteButton
              itemName={item.name}
              voteCount={voteCount}
              voted={voted}
              onClick={() => onVote(item.id)}
              disabled={disabled}
            />
            <WishPageLink id={item.id} name={item.name} />
          </div>
        </>
      }
      onClose={onClose}
    ></CardPopup>
  );
}
