import { createContext, type Dispatch } from 'react';
import type { CollectionMode, FilterState, Game, KeywordId, ViewMode, WishlistItem } from '../data/types';
import type { FilterAction } from './filterReducer';
import type { GameGroup, TableFilter } from '../utils/filterGames';

/** Filter store split by change frequency, so components re-render only for what they read. */

/** The state and the collection it leaves; changes with every filter change. */
export interface FilterResults {
  state: FilterState;
  filteredGames: Game[];
  /** filteredGames as the views lay it out: by group, or one flat list. */
  gameGroups: GameGroup[];
}

/** Everything at once, for a component that needs most of it. */
export interface FilterContextValue extends FilterResults {
  dispatch: Dispatch<FilterAction>;
}

/**
 * What one card or row shows of filters: fitting games and lit keywords. Search, sort, view and
 * list don't change it unless keyword lighting changes.
 */
export interface ItemFilter extends TableFilter {
  lit: ReadonlySet<KeywordId>;
}

/** Which list the page shows, and how; changes only with the toggles. */
export interface FilterLayout {
  collection: CollectionMode;
  view: ViewMode;
}

export const FilterDispatchContext = createContext<Dispatch<FilterAction> | null>(null);
export const FilterResultsContext = createContext<FilterResults | null>(null);
export const ItemFilterContext = createContext<ItemFilter | null>(null);
export const FilterLayoutContext = createContext<FilterLayout | null>(null);

/**
 * The wishlist the filters leave, worked out once for the page by
 * WishlistProvider; null outside it.
 */
export const FilteredWishlistContext = createContext<WishlistItem[] | null>(null);
