import { useMemo, useRef, useState } from 'react';
import type { WishlistItem } from '../data/types';
import { WISHLIST_TYPES, WISHLIST_TYPE_ORDER } from '../data/keywords';
import WishlistCard from './WishlistCard';
import WishlistListView from './WishlistListView';
import WishlistPhoneListView from './WishlistPhoneListView';
import SuggestForm from './SuggestForm';
import CollectionToggle from './CollectionToggle';
import ViewToggle from './ViewToggle';
import ViewFlip from './ViewFlip';
import NoResults from './NoResults';
import AdminPanel from './AdminPanel';
import Notice from './Notice';
import { LoadingCards } from './LoadingList';
import { useFilterResults } from '../context/useFilter';
import { useFilteredWishlist } from '../context/useFilteredWishlist';
import { useAuth } from '../context/useAuth';
import { useWishlistItems } from '../context/useWishlistItems';
import { useWishlistVotes } from '../hooks/useWishlistVotes';
import { useKeepSectionInView } from '../hooks/useKeepSectionInView';
import { useIsPhone } from '../hooks/useIsPhone';
import { groupItems, isGrouped, type WishlistGroup } from '../utils/filterGames';
import { collapseWith, indexFamilies, type FamilyIndex } from '../utils/wishFamilies';
import { wishFamilies } from '../hooks/useWishPager';
import { goToSuggest } from '../client/suggest';
import {
  cardGridClass,
  wishGroupClass,
  groupHeadingClass,
  pickButtonClass,
  pickHeaderClass,
  sectionCountClass,
  sectionHeadClass,
  sectionNameClass,
  sectionSwitchClass,
  sectionTitleClass,
} from './sharedClasses';

/**
 * The "Wishlist" view: the static wishlist plus approved friend suggestions,
 * run through the same filter bar as the collection. The body mounts once
 * the suggestions have loaded, because the votes hook needs its id set
 * fixed for life; until then only the header shows, with the
 * count already filtered so a shared URL never flashes the full total.
 * Stays mounted while the collection is showing (just hidden) so nothing
 * refetches on a toggle; only the visible section carries the anchor id.
 *
 * It wears the collection's clothes (WishlistCard, WishlistListView) and
 * adds what a list to vote on needs: a "Most votes" sort (`votes`, the
 * wishlist's alone; the filter orders it A→Z and this puts the most voted
 * first, and the other list, or a s=votes link without c=want, falls back
 * to the default sort), a line under the heading saying what a vote does,
 * and on the heading's line Suggest a game, which jumps to the form at the
 * bottom. On a phone the heading's line ends in the rows-or-cards switch
 * (ViewFlip), and Suggest a game and Own/Want are in the bar along the bottom
 * (PhoneNav). The wishlist's link is the address bar's (/?c=want).
 */
export default function Wishlist({ hidden = false }: { hidden?: boolean }) {
  const { items, loaded, failed, reload } = useWishlistItems();
  const isPhone = useIsPhone();
  // One entry a family: Wyrmspan and Dragon Academy are pages of Wingspan's.
  const filteredGames = useFilteredWishlist();
  // The index holds whatever the filters or the sort do, so the families' props stay the same and a card they leave alone is not redrawn.
  const index = useMemo(() => indexFamilies(items), [items]);
  const filtered = useMemo(() => collapseWith(filteredGames, index).items, [filteredGames, index]);
  const sectionRef = useRef<HTMLElement>(null);
  useKeepSectionInView(sectionRef, !hidden);
  return (
    <section
      className="wishlist scroll-mt-(--thead-top,91px)"
      id={hidden ? undefined : 'collection'}
      ref={sectionRef}
      hidden={hidden}
    >
      <div className={sectionHeadClass}>
        <div className={sectionNameClass}>
          <h2 className={sectionTitleClass} tabIndex={-1} data-focus-target="title">
            Wishlist
          </h2>
          {failed ? null : loaded ? (
            <span className={sectionCountClass}>
              {filtered.length} {filtered.length === 1 ? 'game' : 'games'}
            </span>
          ) : (
            // Unknown until the games query answers: a bar where the count goes.
            <span className="inline-block h-3 w-14 animate-pulse rounded-sm bg-bg2" aria-hidden="true" />
          )}
        </div>
        {/* The wishlist's counterpart to the collection's Pick for us, on
            the heading's line: the form sits below every entry. */}
        {loaded && !isPhone && (
          <button type="button" className={`pick-btn ${pickButtonClass} ${pickHeaderClass}`} onClick={goToSuggest}>
            Suggest a game
          </button>
        )}
        <div className={sectionSwitchClass}>
          {!isPhone && <CollectionToggle />}
          {isPhone ? <ViewFlip /> : <ViewToggle />}
        </div>
      </div>
      {failed ? (
        // No answer and none saved: say so, rather than an empty list that
        // reads as no games, or as none matching the filters.
        <Notice tone="error" action={{ label: 'Try again', onClick: reload }}>
          The wishlist didn't load. Check the connection, then try again.
        </Notice>
      ) : loaded ? (
        <WishlistBody items={items} filtered={filtered} pagesOf={index.pagesOf} isPhone={isPhone} />
      ) : (
        // A first visit's, while the games query is out: grey cards.
        <LoadingCards label="Loading the wishlist" />
      )}
    </section>
  );
}

function WishlistBody({
  items,
  filtered,
  pagesOf,
  isPhone,
}: {
  items: WishlistItem[];
  filtered: WishlistItem[];
  pagesOf: FamilyIndex['pagesOf'];
  isPhone: boolean;
}) {
  const { state } = useFilterResults();
  const { admin } = useAuth();
  const ids = useMemo(() => items.map((w) => w.id), [items]);
  const { counts, myVotes, toggle, loaded } = useWishlistVotes(ids);
  // Built once a vote, so an entry a sort only moves is not redrawn.
  const families = useMemo(() => wishFamilies(pagesOf, counts, myVotes), [pagesOf, counts, myVotes]);

  // The order by votes is taken once and held: when the counts first load,
  // the sort changes or the filtered list does, but not on a vote, so the
  // entry just voted on doesn't jump away from under the pointer (with
  // another landing where the next tap goes). Its button shows the new
  // count either way. Adjusting state during render, React's pattern for
  // state that follows a key.
  const orderKey = `${loaded}|${state.sort}|${filtered.map((w) => w.id).join(',')}`;
  const [order, setOrder] = useState({ key: orderKey, counts });
  if (order.key !== orderKey) setOrder({ key: orderKey, counts });
  const orderCounts = order.counts;

  // Under the "group" sort, items are grouped by wishlist type with the
  // most-voted first; a column sort clicked on top of it keeps the groups
  // but orders each by that column, as the collection's table does. Every
  // other sort is a flat list in that sort's order.
  const grouped = isGrouped(state);
  const groups = useMemo((): WishlistGroup[] => {
    // Most votes first; the filter left ties in name order.
    if (state.sort === 'votes') {
      return [{ key: null, items: [...filtered].sort((a, b) => (orderCounts[b.id] ?? 0) - (orderCounts[a.id] ?? 0)) }];
    }
    if (!grouped) return [{ key: null, items: filtered }];
    const ordered =
      state.sort === 'group'
        ? [...filtered].sort(
            (a, b) => (orderCounts[b.id] ?? 0) - (orderCounts[a.id] ?? 0) || a.name.localeCompare(b.name),
          )
        : filtered;
    return groupItems(ordered, WISHLIST_TYPE_ORDER, (w) => w.type);
  }, [filtered, grouped, state.sort, orderCounts]);

  const renderGrid = () =>
    groups.map(({ key, items: entries }) => (
      <div className={`wish-group ${wishGroupClass}`} key={key ?? 'all'}>
        {key && <h3 className={groupHeadingClass}>{WISHLIST_TYPES[key]}</h3>}
        <div className={`games-grid wish-grid ${cardGridClass}`}>
          {entries.map((item) => (
            <WishlistCard
              key={item.id}
              item={item}
              family={families.get(item.id)}
              headingLevel={grouped ? 4 : 3}
              voteCount={counts[item.id] ?? 0}
              voted={myVotes.has(item.id)}
              onVote={toggle}
              disabled={!loaded}
            />
          ))}
        </div>
      </div>
    ));

  return (
    <>
      {admin && <AdminPanel />}
      {filtered.length === 0 ? (
        <NoResults kind="wishlist" />
      ) : state.view === 'grid' ? (
        renderGrid()
      ) : isPhone ? (
        <WishlistPhoneListView
          groups={groups}
          families={families}
          counts={counts}
          myVotes={myVotes}
          onVote={toggle}
          disabled={!loaded}
        />
      ) : (
        <WishlistListView
          groups={groups}
          families={families}
          counts={counts}
          myVotes={myVotes}
          onVote={toggle}
          disabled={!loaded}
        />
      )}
      <SuggestForm />
    </>
  );
}
