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

// The wishlist the tests render: the 39 written entries (test-fixtures/game-room.fixture.json), as the
// games query answers them and GamesProvider shapes them, and the games
// query's whole answer, the seed's collection with them (./collection.ts).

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
 * Made-up BoardGameGeek data for a few games, none of it BGG's: wins and a
 * nomination for Ticket to Ride (in the collection) and Lost Cities (on
 * the wishlist), so pages show award pills.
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

/** The slugs of FEW_GAMES, a handful of the collection for a test that doesn't depend on how many games there are. */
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
 * A handful of the weighed collection: it renders 8 games rather than 30. It holds Catan (a weight and games
 * inside it), Uno, Pandemic, Azul, a game of the Social group, Far Out Questions, which BoardGameGeek has not
 * rated, and Ticket to Ride, which has the fixture's awards, and Hogwarts Battle, whose rulebook plays box after box.
 */
export const FEW_GAMES = WEIGHED_GAMES.filter((g) => FEW_SLUGS.includes(g.slug));

/** The games query's answer: the seed's wishlist and `more` games after it, `bgg` (FIXTURE_BGG by default), and the seed's collection. */
export const gamesAnswer = (
  more: ListedGame[] = [],
  bgg: BggEntry[] = FIXTURE_BGG,
  cards: { gameId: string; kind: string; body: string }[] = SETUP_CARDS,
) => ({
  games: { wishlist: [...LISTED, ...more], bgg, collection: ANSWERED, cards },
});

/** The games query's answer with only FEW_GAMES' games in the collection, for a page whose test doesn't depend on how many there are. */
export const fewGamesAnswer = () => {
  const answer = gamesAnswer();
  return {
    games: { ...answer.games, collection: answer.games.collection.filter((g) => FEW_SLUGS.includes(g.id)) },
  };
};
