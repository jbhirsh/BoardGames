import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import type { WishlistItem } from '../data/types';
import { WISHLIST_TYPES, WISHLIST_TYPE_ORDER } from '../data/keywords';
import WishlistCard from './WishlistCard';
import WishlistListView from './WishlistListView';
import WishlistPhoneListView from './WishlistPhoneListView';
import SuggestForm from './SuggestForm';
import CollectionToggle from './CollectionToggle';
import ViewToggle from './ViewToggle';
import ViewFlip from './ViewFlip';
import OwnerTools, { type OwnerPanelProps } from './OwnerTools';
import NoResults from './NoResults';
import Notice from './Notice';
import VoteNotices from './VoteNotices';
import { VoteFailureContext } from '../context/voteFailureContextValue';
import { LoadingCards } from './LoadingList';
import { useFilterResults } from '../context/useFilter';
import { useFilteredWishlist } from '../context/useFilteredWishlist';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { AuthContext } from '../context/authContextValue';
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
 * The "Wishlist" view (/?c=want): the wishlist plus approved suggestions, filtered like the
 * collection. The body mounts once suggestions load, as the votes hook's ids are fixed; the header
 * count is pre-filtered. Stays mounted, hidden, on toggles. Adds "Most votes" sort, vote hint,
 * Suggest a game, and on phones ViewFlip and PhoneNav.
 */
export default function Wishlist({ hidden = false }: { hidden?: boolean }) {
  const { items, loaded, failed, reload } = useWishlistItems();
  const isPhone = useIsPhone();
  // One entry a family: Wyrmspan and Dragon Academy are pages of Wingspan's.
  const filteredGames = useFilteredWishlist();
  // The index holds across filters and sorts, so unchanged cards aren't redrawn.
  const index = useMemo(() => indexFamilies(items), [items]);
  const filtered = useMemo(() => collapseWith(filteredGames, index).items, [filteredGames, index]);
  const auth = useAuth();
  const ownerPanel = useOwnerPanel(auth.admin);
  const sectionRef = useRef<HTMLElement>(null);
  useKeepSectionInView(sectionRef, !hidden);
  return (
    <section
      className="wishlist scroll-mt-(--thead-top,91px)"
      id={hidden ? undefined : 'collection'}
      ref={sectionRef}
      hidden={hidden}
    >
      {/* A phone's owner tools hang from the whole line. */}
      <div className={`relative ${sectionHeadClass}`}>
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
          {loaded && ownerPanel && <OwnerTools panel={ownerPanel} />}
          {isPhone ? <ViewFlip /> : <ViewToggle />}
        </div>
      </div>
      {failed ? (
        // No answer and none saved: say so, not an empty list reading as no matches.
        <Notice tone="error" action={{ label: 'Try again', onClick: reload }}>
          The wishlist didn't load. Check the connection, then try again.
        </Notice>
      ) : loaded ? (
        <WishlistBody
          items={items}
          filtered={filtered}
          pagesOf={index.pagesOf}
          isPhone={isPhone}
          // The pencils wait for the owner's code with the tools button, so both come at once.
          auth={auth.admin && !ownerPanel ? { ...auth, admin: false } : auth}
        />
      ) : (
        // A first visit's, while the games query is out: grey cards.
        <LoadingCards label="Loading the wishlist" />
      )}
    </section>
  );
}

const NO_IDS: readonly string[] = [];

function WishlistBody({
  items,
  filtered,
  pagesOf,
  isPhone,
  auth,
}: {
  items: WishlistItem[];
  filtered: WishlistItem[];
  pagesOf: FamilyIndex['pagesOf'];
  isPhone: boolean;
  auth: ReturnType<typeof useAuth>;
}) {
  const { state } = useFilterResults();
  // The votes hook asks again for each new id set, so the set is memoized.
  const ids = useMemo(() => items.map((w) => w.id), [items]);
  // Votes wait for the fresh list, so a game a saved copy lacks isn't ordered as unvoted.
  const { stale } = useGames();
  const votes = useWishlistVotes(stale ? NO_IDS : ids);
  const { counts, myVotes, toggle, loadFailed, reload, failedVote, retryVote, dismissVote } = votes;
  // Kept the same from render to render, so a card with nothing new isn't drawn again.
  const vote = useCallback((itemId: string) => void toggle(itemId), [toggle]);
  const loaded = !stale && votes.loaded;
  // The open pop-up's place for a failed vote, when there is one.
  const [popupSlot, setPopupSlot] = useState<HTMLElement | null>(null);
  const voteFailure = useMemo(
    () => ({ failed: failedVote !== null, retry: retryVote, popupRef: setPopupSlot }),
    [failedVote, retryVote],
  );
  // Built once a vote, so an entry a sort only moves is not redrawn.
  const families = useMemo(() => wishFamilies(pagesOf, counts, myVotes), [pagesOf, counts, myVotes]);

  // Vote order is held until first counts, sort or list changes, not on votes, so voted entries
  // don't jump. State adjusted during render.
  const orderKey = `${loaded}|${state.sort}|${filtered.map((w) => w.id).join(',')}`;
  const [order, setOrder] = useState({ key: orderKey, counts });
  if (order.key !== orderKey) setOrder({ key: orderKey, counts });
  const orderCounts = order.counts;

  // "group" sorts by wishlist type, most-voted first; a column sort keeps groups, ordering within.
  // Others are flat.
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
              onVote={vote}
              disabled={!loaded}
            />
          ))}
        </div>
      </div>
    ));

  return (
    <AuthContext.Provider value={auth}>
      <VoteNotices
        floating
        loadFailed={loadFailed}
        onReload={reload}
        failed={failedVote !== null && popupSlot === null}
        onRetry={retryVote}
        onDismiss={dismissVote}
      />
      <VoteFailureContext.Provider value={voteFailure}>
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
            onVote={vote}
            disabled={!loaded}
          />
        ) : (
          <WishlistListView
            groups={groups}
            families={families}
            counts={counts}
            myVotes={myVotes}
            onVote={vote}
            disabled={!loaded}
          />
        )}
        <SuggestForm />
      </VoteFailureContext.Provider>
    </AuthContext.Provider>
  );
}

/** The owner's panel, once its code is in: no visitor loads it. Null until then. */
function useOwnerPanel(admin: boolean): ComponentType<OwnerPanelProps> | null {
  const [loaded, setLoaded] = useState<{ Panel: ComponentType<OwnerPanelProps> } | null>(null);
  useEffect(() => {
    if (!admin) return;
    void import('./AdminPanel').then(
      (module) => setLoaded({ Panel: module.default }),
      () => setLoaded({ Panel: AdminPanelUnloaded }),
    );
  }, [admin]);
  return admin && loaded ? loaded.Panel : null;
}

const AdminPanelUnloaded = () => <Notice tone="error">Couldn’t load your tools. Reload the page to try again.</Notice>;
