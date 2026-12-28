import { SCORE_PICTURES } from '../../../test-fixtures/scorePictures';
import seed from '../../../test-fixtures/game-room.fixture.json';
import { SETUP_CARDS } from '../../../test-fixtures/setupCards';
import { ANSWERED, COLLECTION, COMING_SOON, SHELF } from './collection';
import type { WishlistItem } from '../../data/types';
import {
  collectionWithBgg,
  indexBgg,
  toWishlistItem,
  type BggEntry,
  type BggIndex,
  type ListedGame,
} from '../../utils/bggInfo';

// The tests' wishlist: the fixture's 39 entries as the query answers, plus the seed's collection
// (./collection.ts).

const SOURCES = { curated: 'CURATED', friend: 'FRIEND', owner: 'OWNER' } as const;

/** The seed's wishlist as the games query answers it. */
const LISTED: ListedGame[] = seed.wishlist.map((g) => ({
  ...g,
  // Its art as the indexing run records it (#384), on this site's own paths, which are the store's too.
  art: { url: `/art/${g.id}.webp` },
  source: SOURCES[g.source as keyof typeof SOURCES],
  note: '',
}));

/** The seed's wishlist as the page shows it, with `bgg` (none by default) for its BoardGameGeek data. */
const wishlistItems = (bgg: BggIndex = new Map()): WishlistItem[] => LISTED.map((g) => toWishlistItem(g, bgg));

export const WISHLIST: WishlistItem[] = wishlistItems();

const FEW_WISH_IDS = [
  'lost-cities',
  'nemesis',
  'splendor',
  'wyrmspan',
  'wyrmspan-dragon-academy',
  'dominion-seaside',
  'catan-seafarers',
  'zombie-burrito',
  'star-realms',
  'the-crew',
  'wingspan',
  'wavelength',
];

/** 12 wishes, not 39, with two or more of most types, a family and two expansions. */
export const FEW_WISHES = WISHLIST.filter((w) => FEW_WISH_IDS.includes(w.id));

/** A friend's approved suggestion as the games query answers it, with `over` changed. */
export const suggested = (over: Partial<ListedGame> = {}): ListedGame => ({
  id: 'sug-1',
  name: 'Azul',
  source: 'FRIEND',
  suggestedBy: 'Sam',
  note: '',
  players: null,
  minPlayers: 1,
  maxPlayers: 99,
  dur: null,
  minutes: 0,
  description: '',
  keywords: [],
  section: null,
  bggId: null,
  ...over,
});

/**
 * Made-up BGG wins and a nomination for Ticket to Ride and Lost Cities, so
 * pages show award pills.
 */
const FIXTURE_BGG: BggEntry[] = [
  { bggId: 50, weight: 1.5, honours: [{ name: 'Fixture Award Best Card Game', year: 2000, result: 'Winner' }] },
  {
    bggId: 9209,
    weight: 1.8,
    honours: [
      { name: 'Spiel des Jahres', year: 2004, result: 'Winner' },
      { name: 'Fixture Award Best Family Game', year: 2004, result: 'Winner' },
      { name: 'Fixture Award Game of the Year', year: 2005, result: 'Nominee' },
    ],
  },
];

/** A made-up weight for a BGG id, 1.0 to 4.9, the same as e2e's (e2e/games.ts). */
const fixtureWeight = (bggId: number) => 1 + ((bggId * 7) % 40) / 10;

/** Made-up weights for every game in the collection and the games inside them, with FIXTURE_BGG's honours. */
export const COLLECTION_BGG: BggEntry[] = [
  ...new Set(
    COLLECTION.flatMap((g) => [g, ...(g.subgames ?? [])]).flatMap((t) => (t.bgg === undefined ? [] : [t.bgg])),
  ),
].map((bggId) => FIXTURE_BGG.find((f) => f.bggId === bggId) ?? { bggId, weight: fixtureWeight(bggId), honours: [] });

/** The collection as the page shows it with COLLECTION_BGG. */
export const WEIGHED_GAMES = collectionWithBgg(SHELF, indexBgg(COLLECTION_BGG));
export const WEIGHED_COMING_SOON = collectionWithBgg(COMING_SOON, indexBgg(COLLECTION_BGG));

/** FEW_GAMES' slugs, for tests independent of game count. */
const FEW_SLUGS = [
  'catan',
  'uno',
  'pandemic',
  'one-night-werewolf',
  'far-out-questions',
  'azul',
  'ticket-to-ride',
  'hogwarts-battle',
];

/**
 * 8 games, not 30: Catan, Uno, Pandemic, Azul, a Social one, Far Out Questions (unrated). Also Ticket to Ride
 * (awards) and Hogwarts Battle (box-after-box rulebook).
 */
export const FEW_GAMES = WEIGHED_GAMES.filter((g) => FEW_SLUGS.includes(g.slug));

const THREE_SLUGS = ['azul', 'catan', 'uno'];

/** Azul, Catan and Uno, for a test that needs only some games: three draw in half the time of eight. */
export const THREE_GAMES = FEW_GAMES.filter((g) => THREE_SLUGS.includes(g.slug));

/** The games query's answer: the seed's wishlist and `more` games after it, `bgg` (FIXTURE_BGG by default), and the seed's collection. */
export const gamesAnswer = (
  more: ListedGame[] = [],
  bgg: BggEntry[] = FIXTURE_BGG,
  cards: { gameId: string; kind: string; body: string }[] = SETUP_CARDS,
) => ({
  games: { wishlist: [...LISTED, ...more], bgg, collection: ANSWERED, cards, scorePictures: SCORE_PICTURES },
});

/** The query's answer with only FEW_WISHES and `more` after them. */
export const fewWishesAnswer = (more: ListedGame[] = []) => {
  const answer = gamesAnswer();
  return {
    games: {
      ...answer.games,
      wishlist: [...answer.games.wishlist.filter((w) => FEW_WISH_IDS.includes(w.id)), ...more],
    },
  };
};

/** The query's answer with only THREE_GAMES, Lost Cities and Splendor. */
export const threeGamesAnswer = () => answerWith(THREE_SLUGS, ['lost-cities', 'splendor']);

/** The query's answer with only these games and wishes, for a page a test scans whole or walks. */
export const answerWith = (games: string[], wishes: string[] = []) => {
  const answer = gamesAnswer();
  return {
    games: {
      ...answer.games,
      collection: answer.games.collection.filter((g) => games.includes(g.id)),
      wishlist: answer.games.wishlist.filter((w) => wishes.includes(w.id)),
    },
  };
};
