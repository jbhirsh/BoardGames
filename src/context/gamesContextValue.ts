import { createContext } from 'react';
import type { CollectionStatus, Game, WishlistItem } from '../data/types';
import type { GameCards } from '../data/gameCards';
import type { BggIndex } from '../utils/bggInfo';

/** The games query's answer as the page uses it (GamesProvider). */
export interface GamesData {
  /** Every game on the wishlist; empty until the query answers. */
  wishlist: WishlistItem[];
  /** What BoardGameGeek says about every game the site knows, by BGG id. */
  bgg: BggIndex;
  /**
   * The collection on the shelf, and Coming Soon, with BGG's difficulty,
   * awards and the owner's picked summaries; empty until the query answers.
   */
  collection: Game[];
  comingSoon: Game[];
  /** The cards the owner approved, by game (its slug), none when absent: the setup card, Scoring Rules and Score Calculator of a game with none in code (data/gameCards.ts). */
  cards?: ReadonlyMap<string, GameCards>;
  /** Whether `collection` and `comingSoon` hold the collection yet. */
  collectionStatus: CollectionStatus;
  /** False until the query has settled (a failure settles it too). */
  loaded: boolean;
  /** True when it settled with no answer at all: the first ask failed, and no saved answer stood in. */
  failed: boolean;
  /** Ask again: after the owner changes the wishlist, or from a Try again. */
  reload: () => void;
}

/**
 * Outside the provider (a component's own test, a page without it), nothing
 * at all, already loaded: a test that needs the collection wraps its page in
 * one (src/__tests__/helpers/GamesFixture.tsx).
 */
export const GamesContext = createContext<GamesData>({
  wishlist: [],
  bgg: new Map(),
  collection: [],
  comingSoon: [],
  cards: new Map(),
  collectionStatus: 'loaded',
  loaded: true,
  failed: false,
  reload: () => {},
});
