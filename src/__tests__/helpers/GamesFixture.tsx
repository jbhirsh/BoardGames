import type { ReactNode } from 'react';
import { GamesContext, type GamesData } from '../../context/gamesContextValue';
import type { Game } from '../../data/types';
import { readCards } from '../../data/gameCards';
import { readPictures } from '../../data/scorePictures';
import { SCORE_PAD_CARDS } from '../../../test-fixtures/scorePadCards';
import { SCORE_PICTURES } from '../../../test-fixtures/scorePictures';
import { SETUP_CARDS } from '../../../test-fixtures/setupCards';
import { indexBgg } from '../../utils/bggInfo';
import { COMING_SOON, SHELF } from './collection';
import { COLLECTION_BGG, WEIGHED_COMING_SOON, WEIGHED_GAMES, WISHLIST } from './wishlist';

/** The setup and score cards a game has, as GamesProvider reads them. */
const CARDS = readCards([...SETUP_CARDS, ...SCORE_PAD_CARDS]);
const PICTURES = readPictures(SCORE_PICTURES);

/** The games query's answer already in, with made-up weights for the collection, for a component's own test. */
export function GamesFixture({ children, games = WEIGHED_GAMES }: { children: ReactNode; games?: Game[] }) {
  return (
    <GamesContext.Provider
      value={{
        wishlist: WISHLIST,
        bgg: indexBgg(COLLECTION_BGG),
        collection: games,
        cards: CARDS,
        pictures: PICTURES,
        cardsStatus: 'loaded',
        comingSoon: WEIGHED_COMING_SOON,
        collectionStatus: 'loaded',
        loaded: true,
        failed: false,
        reload: () => {},
      }}
    >
      {children}
    </GamesContext.Provider>
  );
}

/**
 * The seed's collection without BGG or wishlist, loaded; `over` sets
 * loading or failed.
 */
export function CollectionFixture({ children, ...over }: { children: ReactNode } & Partial<GamesData>) {
  return (
    <GamesContext.Provider
      value={{
        wishlist: [],
        bgg: new Map(),
        collection: SHELF,
        cards: CARDS,
        pictures: PICTURES,
        cardsStatus: 'loaded',
        comingSoon: COMING_SOON,
        collectionStatus: 'loaded',
        loaded: true,
        failed: false,
        reload: () => {},
        ...over,
      }}
    >
      {children}
    </GamesContext.Provider>
  );
}
