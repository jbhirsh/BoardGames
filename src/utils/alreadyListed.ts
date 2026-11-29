import type { Game, WishlistItem } from '../data/types';
import { normalizeName } from './normalizeName';

/**
 * Why a game doesn't need adding: we own it (`owned`, the collection on the
 * shelf and on its way), or the wishlist (`wishlist`) already has it, each as
 * the page loaded it: before the games query answers, neither, and the API
 * refuses a duplicate anyway. Names match the loose way the API checks for
 * one, so the forms refuse what it would refuse.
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
