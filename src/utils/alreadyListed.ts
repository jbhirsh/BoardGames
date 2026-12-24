import type { Game, WishlistItem } from '../data/types';
import { normalizeName } from './normalizeName';

/**
 * Why a game needn't be added: `owned` (shelf and coming) or `wishlist`, as loaded. Before that,
 * the API refuses duplicates anyway. Names match as loosely as the API's check.
 */
export function alreadyListed(
  game: string,
  wishlist: readonly WishlistItem[],
  owned: readonly Pick<Game, 'name'>[],
): string | null {
  const key = normalizeName(game);
  if (!key) return null;
  const ours = owned.find((g) => normalizeName(g.name) === key);
  if (ours) return `We already own ${ours.name}.`;
  const wanted = wishlist.find((w) => normalizeName(w.name) === key);
  if (wanted) return `${wanted.name} is already on the wishlist.`;
  return null;
}
