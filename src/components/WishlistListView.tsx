import { WISHLIST_TYPES } from '../data/keywords';
import { useOpenRow } from '../hooks/useOpenRow';
import type { WishlistGroup } from '../utils/filterGames';
import type { WishFamily } from '../hooks/useWishPager';
import GamesTableHead, { TABLE_COLUMNS } from './GamesTableHead';
import GroupedRows from './GroupedRows';
import WishlistRow from './WishlistRow';
import { tableClass, tableWrapClass } from './tableClasses';

interface Props {
  groups: WishlistGroup[];
  families: ReadonlyMap<string, WishFamily>;
  counts: Record<string, number>;
  myVotes: Set<string>;
  onVote: (id: string) => void;
  disabled: boolean;
}

/**
 * The wishlist as the collection's table, with a vote column; rows show shortDesc. A row opens its
 * WishPopup, the open one being local state.
 */
export default function WishlistListView({ groups, families, counts, myVotes, onVote, disabled }: Props) {
  const [openRow, toggleRow] = useOpenRow();

  return (
    <div className={tableWrapClass}>
      <table className={tableClass}>
        <GamesTableHead />
        <tbody>
          <GroupedRows
            groups={groups}
            labels={WISHLIST_TYPES}
            columns={TABLE_COLUMNS}
            row={(item) => (
              <WishlistRow
                key={item.id}
                item={item}
                family={families.get(item.id)}
                voteCount={counts[item.id] ?? 0}
                voted={myVotes.has(item.id)}
                onVote={onVote}
                disabled={disabled}
                isOpen={openRow === item.id}
                onToggle={toggleRow}
              />
            )}
          />
        </tbody>
      </table>
    </div>
  );
}
