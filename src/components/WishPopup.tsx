import type { WishlistItem } from '../data/types';
import { useWishEntry, type WishFamily } from '../hooks/useWishPager';
import PopupPager, { VersionDots } from './PopupPager';
import CardPopup from './CardPopup';
import CardEditButton from './CardEditButton';
import { fromWishlist } from '../utils/editTarget';
import DifficultyMeta from './DifficultyMeta';
import { ExpansionPill } from './KeywordPill';
import { useOwnedGames } from '../context/useGames';
import KindTag from './KindTag';
import { needsBase, withNeeds } from '../utils/wishNeeds';
import VoteButton from './VoteButton';
import WishPageLink from './WishPageLink';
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
 * A wishlist entry's pop-up (CardPopup), shared by its card, row and line: the
 * full description, the base game an expansion needs and who suggested it,
 * the owner's controls, and, in the pinned bar, the vote and the arrow to the
 * game's own page, where Buy and Tutorial are.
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
  return (
    <CardPopup
      id={`pop-${head.id}`}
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
      lead={needsBase(item) ? <ExpansionPill /> : undefined}
      short={withNeeds(item.desc, needsBase(item), owned)}
      detail={item.detail}
      awards={item.awards}
      foot={
        <>
          <VersionDots pager={pager} plain />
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
