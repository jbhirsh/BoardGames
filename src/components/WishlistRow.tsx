import { memo } from 'react';
import CardEditButton from './CardEditButton';
import { fromWishlist } from '../utils/editTarget';
import type { WishlistItem } from '../data/types';
import { useWishEntry, type WishFamily } from '../hooks/useWishPager';
import ArtPager from './ArtPager';
import VoteHeart from './VoteHeart';
import WishPopup from './WishPopup';
import WishPageLink from './WishPageLink';
import TableRowCells from './TableRowCells';
import { shortDesc } from '../utils/shortDesc';
import { needsBase, withNeeds } from '../utils/wishNeeds';
import { useOwnedGames } from '../context/useGames';
import { wishAnchor } from '../utils/heroCovers';
import { glidingRowClass } from './sharedClasses';

interface Props {
  /** The entry; a family's first page. */
  item: WishlistItem;
  /** The family it stands for, when it has more than one page. */
  family?: WishFamily;
  voteCount: number;
  voted: boolean;
  /** Called with the entry's id, as onToggle is, so one callback serves every row. */
  onVote: (id: string) => void;
  disabled?: boolean;
  isOpen: boolean;
  onToggle: (id: string, anchor: string) => void;
}

/**
 * A wishlist list row: the collection's table row, vote heart over page arrow. Opens WishPopup. Memoized.
 */
export default memo(WishlistRow);

function WishlistRow({
  item: head,
  voteCount: headVotes,
  voted: headVoted,
  family,
  onVote,
  disabled,
  isOpen,
  onToggle: toggleRow,
}: Props) {
  const { pager, item, voteCount, voted } = useWishEntry(head, headVotes, headVoted, family);
  const owned = useOwnedGames().some((g) => g.name === needsBase(item));
  const onToggle = () => toggleRow(head.id, wishAnchor(head.id));
  return (
    <>
      <tr
        id={wishAnchor(head.id)}
        className={`game-row group/row cursor-pointer scroll-mt-[calc(var(--thead-top,91px)+48px)] ${glidingRowClass} ${isOpen ? 'open' : ''}`}
        onClick={onToggle}
        data-testid="wishlist-item"
        data-item-id={head.id}
      >
        <TableRowCells
          name={item.name}
          img={item.img}
          artOverlay={<ArtPager pager={pager} />}
          paged={pager.pages > 1}
          edit={<CardEditButton name={item.name} target={() => fromWishlist(item)} />}
          players={item.players}
          dur={item.dur}
          mins={item.mins}
          short={withNeeds(item.short ?? shortDesc(item.desc), needsBase(item), owned)}
          kw={item.kw}
          awards={item.awards}
          isOpen={isOpen}
          onToggle={onToggle}
          play={
            <div className="col-vote flex flex-col items-center gap-2">
              <VoteHeart
                where="line"
                itemName={item.name}
                voteCount={voteCount}
                voted={voted}
                onClick={(e) => {
                  e.stopPropagation();
                  onVote(item.id);
                }}
                disabled={disabled}
              />
              <WishPageLink id={item.id} name={item.name} />
            </div>
          }
        />
      </tr>
      {isOpen && (
        <WishPopup
          item={head}
          family={family}
          startAt={item.id}
          voteCount={headVotes}
          voted={headVoted}
          onVote={onVote}
          disabled={disabled}
          onClose={onToggle}
        />
      )}
    </>
  );
}
