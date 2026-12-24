import { useCallback } from 'react';
import { alreadyListed } from '../utils/alreadyListed';
import { useOwnedGames } from './useGames';
import { useWishlistItems } from './useWishlistItems';

/**
 * Why a typed game needn't be added (utils/alreadyListed.ts), checked by SuggestForm and owner
 * forms before the API.
 */
export function useAlreadyListed(): (game: string) => string | null {
  const { items: wishlist } = useWishlistItems();
  const owned = useOwnedGames();
  return useCallback((game: string) => alreadyListed(game, wishlist, owned), [wishlist, owned]);
}
