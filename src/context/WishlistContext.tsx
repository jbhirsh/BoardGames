import { useContext, useMemo, type ReactNode } from 'react';
import { filterWishlist } from '../utils/filterGames';
import { WishlistContext } from './wishlistContextValue';
import { FilteredWishlistContext, FilterResultsContext } from './filterContextValue';
import { useGames } from './useGames';

/**
 * The page's one "wishlist", from GamesProvider, used by the section, keyword counts and hero.
 * Filtered once for section, filter sheet count, empty state and hero covers.
 */
export function WishlistProvider({ children }: { children: ReactNode }) {
  const { wishlist: items, loaded, failed, reload } = useGames();
  const value = useMemo(() => ({ items, loaded, failed, reload }), [items, loaded, failed, reload]);
  const state = useContext(FilterResultsContext)?.state;
  const filtered = useMemo(() => (state ? filterWishlist(items, state) : null), [items, state]);
  return (
    <WishlistContext.Provider value={value}>
      <FilteredWishlistContext.Provider value={filtered}>{children}</FilteredWishlistContext.Provider>
    </WishlistContext.Provider>
  );
}
