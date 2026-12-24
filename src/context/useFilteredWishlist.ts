import { useContext, useMemo } from 'react';
import type { WishlistItem } from '../data/types';
import { filterWishlist } from '../utils/filterGames';
import { FilteredWishlistContext } from './filterContextValue';
import { useFilterResults } from './useFilter';
import { useWishlistItems } from './useWishlistItems';

/** The filtered wishlist: WishlistProvider's, or from the static list outside it. */
export function useFilteredWishlist(): WishlistItem[] {
  const provided = useContext(FilteredWishlistContext);
  const { state } = useFilterResults();
  const { items } = useWishlistItems();
  return useMemo(() => provided ?? filterWishlist(items, state), [provided, items, state]);
}
