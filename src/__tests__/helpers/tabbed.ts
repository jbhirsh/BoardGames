import { SHELF } from './collection';
import { hasVersionPager } from '../../utils/versions';

/**
 * The collection with the tab strip back on the games that have a table
 * pager instead (hasVersionPager): such a game's last add-on is made a card
 * game, which is no version to choose. For the tests of what the strip and
 * the setup card do on a game, as Catan and Dominion once showed them.
 */
export const TABBED = SHELF.map((g) =>
  hasVersionPager(g)
    ? {
        ...g,
        subgames: g.subgames?.map((s, i, all) => (i === all.length - 1 ? { ...s, kind: 'card-game' as const } : s)),
      }
    : g,
);
