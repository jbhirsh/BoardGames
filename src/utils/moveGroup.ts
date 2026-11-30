import { GROUP_ORDER } from '../data/keywords';
import type { GroupId, WishlistType } from '../data/types';

/**
 * The collection group a wishlist game most likely files under, to
 * preselect it in the "We bought it" dialog: the wishlist's five sections
 * don't match the collection's five groups, so only the clear ones map
 * (cooperative to cooperative, party to party; strategy, heavy strategy and
 * two-player to strategy). A game suggested by friends, or anything else,
 * has none: the owner chooses, as the dialog requires.
 */
export function groupForSection(type: WishlistType): GroupId | '' {
  switch (type) {
    case 'coop':
      return 'coop';
    case 'party':
      return 'party';
    case 'strategy':
    case 'heavy':
    case 'two-player':
      return 'strat';
    default:
      return '';
  }
}

/** The groups the dialog offers, in the collection's order. */
export const GROUP_CHOICES: readonly GroupId[] = GROUP_ORDER;
