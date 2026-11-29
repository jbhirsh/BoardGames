import { useCallback } from 'react';
import { alreadyListed } from '../utils/alreadyListed';
import { useOwnedGames } from './useGames';
import { useWishlistItems } from './useWishlistItems';

/**
 * Why a game typed into a form needn't be added (utils/alreadyListed.ts),
 * against the collection and the wishlist as the page has them: what
 * SuggestForm and the owner's forms check before asking the API.
 */
export function useAlreadyListed(): (game: string) => string | null {
  const { items: wishlist } = useWishlistItems();
  const owned = useOwnedGames();
  return useCallback((game: string) => alreadyListed(game, wishlist, owned), [wishlist, owned]);
}
