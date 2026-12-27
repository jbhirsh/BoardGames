import { createContext } from 'react';
import type { CollectionStatus, Game, WishlistItem } from '../data/types';
import type { GameCards } from '../data/gameCards';
import type { ScorePictures } from '../data/scorePictures';
import type { BggIndex } from '../utils/bggInfo';

/** The games query's answer as the page uses it (GamesProvider). */
export interface GamesData {
  /** Every game on the wishlist; empty until the query answers. */
  wishlist: WishlistItem[];
  /** What BoardGameGeek says about every game the site knows, by BGG id. */
  bgg: BggIndex;
  /**
   * The shelf collection and Coming Soon, with BGG difficulty, awards and summaries; empty until
   * answered.
   */
  collection: Game[];
  comingSoon: Game[];
  /** Owner-approved cards by game slug (data/gameCards.ts); absent means none. */
  cards?: ReadonlyMap<string, GameCards>;
  /** The score sheets' pictures by name (data/scorePictures.ts); absent means none. */
  pictures?: ScorePictures;
  /** Whether `cards` holds them yet: they are asked for apart from the games, and can settle later. */
  cardsStatus: CollectionStatus;
  /** Whether `collection` and `comingSoon` hold the collection yet. */
  collectionStatus: CollectionStatus;
  /** False until the query has settled (a failure settles it too) or a saved copy shows. */
  loaded: boolean;
  /** What shows was saved on an earlier visit: a game or card missing from it may still arrive. */
  stale?: boolean;
  /** What shows is that saved copy, and no ask has answered since, though one may have failed. */
  savedOnly?: boolean;
  /** True when it settled with no answer at all: the first ask failed, and no saved answer stood in. */
  failed: boolean;
  /** Ask again: after the owner changes the wishlist, or from a Try again. */
  reload: () => void;
}

/**
 * Outside the provider, nothing, already loaded; tests needing the collection use GamesFixture
 * (src/__tests__/helpers/).
 */
export const GamesContext = createContext<GamesData>({
  wishlist: [],
  bgg: new Map(),
  collection: [],
  comingSoon: [],
  cards: new Map(),
  pictures: new Map(),
  cardsStatus: 'loaded',
  collectionStatus: 'loaded',
  loaded: true,
  failed: false,
  reload: () => {},
});
