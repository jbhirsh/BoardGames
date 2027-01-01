import { useFilter } from '../context/useFilter';
import { useWishlistItems } from '../context/useWishlistItems';
import { useFilteredWishlist } from '../context/useFilteredWishlist';
import { useGames } from '../context/useGames';
import { filterGames, filterWishlist } from '../utils/filterGames';
import { activeFilters, listFilters, relaxations } from '../utils/relaxFilters';
import { focusSection } from '../client/focus';
import { tapTargetBorderedClass, tapTargetClass } from './sharedClasses';
import { usePollVote } from '../context/pollContext';

interface Props {
  /** Which list came up empty; the other one is offered when it has matches. */
  kind: 'games' | 'wishlist';
}

const plural = (n: number) => `${n} ${n === 1 ? 'game' : 'games'}`;
const fit = (n: number) => (n === 1 ? 'fits' : 'fit');

const clearClass = `cursor-pointer rounded-[20px] bg-blue-fill px-5.5 py-2.25 text-[14px] text-on-fill [transition:background_0.2s] hover:bg-blue-fill-hover ${tapTargetClass}`;
const boxClass = 'col-span-full rounded-panel border border-border bg-surface px-10 py-16 text-center';

/**
 * Empty state naming the emptying filters, with one-tap drops for those
 * that restore results. A poll has no other list to offer, only its own games.
 */
export default function NoResults(props: Props) {
  return usePollVote() ? <NoPollResults /> : <NoListResults {...props} />;
}

function NoPollResults() {
  const { dispatch } = useFilter();
  return (
    <div className={boxClass}>
      <p className="mb-4 text-[14px] text-text2">No games in this poll match your filters.</p>
      <button
        type="button"
        className={clearClass}
        onClick={() => {
          dispatch({ type: 'CLEAR_ALL' });
          focusSection();
        }}
      >
        Clear filters
      </button>
    </div>
  );
}

function NoListResults({ kind }: Props) {
  const { state, dispatch: send, filteredGames } = useFilter();
  // Every action here empties or swaps the list, so this block unmounts and
  // the focused button with it. Hand focus to the heading of the section
  // that shows next, rather than dropping it on the page.
  const dispatch: typeof send = (action) => {
    send(action);
    focusSection();
  };
  const { items } = useWishlistItems();
  const { collection, comingSoon } = useGames();
  const filteredWishlist = useFilteredWishlist();
  const count =
    kind === 'games'
      ? (s: typeof state) => filterGames(collection, s).length
      : (s: typeof state) => filterWishlist(items, s).length;
  const filters = activeFilters(state);
  const options = relaxations(state, count).slice(0, 3);
  const otherCount = kind === 'games' ? filteredWishlist.length : filteredGames.length;
  const noun = kind === 'games' ? 'games' : 'wishlist games';
  // If only arriving games (listed below) match, say so rather than seem
  // contradictory.
  const arriving = kind === 'games' ? filterGames(comingSoon, state).length : 0;

  return (
    <div className={boxClass}>
      {filters.length > 0 && (
        <p className="mb-1 text-[14px] text-text2">Filtering for {listFilters(filters, state.keywordMode)}.</p>
      )}
      <p className="mb-4 text-[14px] text-text2">No {noun} match your filters.</p>
      {arriving > 0 && (
        <p className="-mt-2.5 mb-4 text-[14px] text-text2">
          {plural(arriving)} on the way {fit(arriving)}, under Coming Soon below.
        </p>
      )}
      <div className="mx-auto mb-4 grid w-fit max-w-full justify-items-stretch gap-2 text-center">
        {options.length > 0 && (
          <ul className="contents" aria-label="Loosen the filters">
            {options.map((r) => (
              <li key={r.id} className="grid">
                <button
                  type="button"
                  className={`cursor-pointer rounded-[20px] border border-blue-tint/30 bg-blue-bg px-3.5 py-2 text-[14px] font-semibold text-blue hover:bg-blue-bg2 ${tapTargetBorderedClass}`}
                  aria-label={`Drop ${r.label}, ${plural(r.count)}`}
                  onClick={() => dispatch({ type: 'SET_FILTERS', payload: r.without })}
                >
                  Drop {r.label} <span aria-hidden="true">→</span> {plural(r.count)}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className={clearClass} onClick={() => dispatch({ type: 'CLEAR_ALL' })}>
          Clear filters
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-4">
        {otherCount > 0 && (
          <button
            type="button"
            className={`cursor-pointer px-0.5 py-1.5 text-[14px] font-semibold text-blue hover:underline ${tapTargetClass}`}
            onClick={() => dispatch({ type: 'SET_COLLECTION', payload: kind === 'games' ? 'want' : 'own' })}
          >
            {kind === 'games'
              ? `${plural(otherCount)} on the wishlist ${fit(otherCount)}`
              : `${plural(otherCount)} we own ${fit(otherCount)}`}
          </button>
        )}
      </div>
    </div>
  );
}
