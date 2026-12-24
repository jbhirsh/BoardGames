import { SHELF } from './collection';
import { hasVersionPager } from '../../utils/versions';

/**
 * The collection with tab strips restored to table-pager games
 * (hasVersionPager), last add-on made a card game. For strip and setup-card
 * tests, as Catan and Dominion once showed.
 */
export const TABBED = SHELF.map((g) =>
  hasVersionPager(g)
    ? {
        ...g,
        subgames: g.subgames?.map((s, i, all) => (i === all.length - 1 ? { ...s, kind: 'card-game' as const } : s)),
      }
    : g,
);
