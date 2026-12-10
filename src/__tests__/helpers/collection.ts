import { screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import seed from '../../../test-fixtures/game-room.fixture.json';
import { contentHash } from '../../../api/_lib/blobFiles';
import { collectionGame, type AnsweredGame } from '../../data/collection';
import type { GamesData } from '../../context/gamesContextValue';
import type { Game } from '../../data/types';

// The collection the tests render: test-fixtures/game-room.fixture.json's, the games query's
// answer as e2e stubs it too, through the client's own adapter
// (src/data/collection.ts), split by status as GamesProvider splits it.

/**
 * The sizes of the real rulebooks' PDFs when they moved to storage (#384), so
 * the tests that show or compare a size (RulesPage's "4.6 MB", the 3 MB below
 * which a rulebook saves itself) keep the numbers they were written with.
 */
const SIZES: Record<string, number> = {
  '7-wonders': 4616897,
  'analyze-me': 88524,
  'arkham-horror-remastered': 21658203,
  azul: 1470444,
  bananagrams: 1385034,
  'card-deck': 2220,
  'card-deck.crazy-eights': 1787,
  'card-deck.egyptian-ratscrew': 2002,
  'card-deck.euchre': 2406,
  'card-deck.go-fish': 1694,
  'card-deck.golf': 1857,
  'card-deck.hearts': 2231,
  'card-deck.klondike': 1855,
  'card-deck.president': 1745,
  'card-deck.rummy': 2617,
  'card-deck.spades': 1954,
  'card-deck.speed': 1851,
  'card-deck.spoons': 1743,
  'cards-against-humanity': 1223919,
  'caroling-charades': 2182,
  catan: 3661594,
  'catan.5-6-player-extension': 3974465,
  'catan.cities-and-knights': 6310759,
  codenames: 1605518,
  cranium: 1092052,
  dominion: 6929556,
  'dominion.intrigue': 2073963,
  'dungeon-crawler-carl-unstoppable': 12913832,
  'exploding-kittens': 5233521,
  'far-out-questions': 2315,
  'for-the-girls': 1583925,
  'hogwarts-battle': 5913543,
  'hogwarts-battle.game-2': 4796370,
  'hogwarts-battle.game-3': 6453118,
  'hogwarts-battle.game-4': 5066273,
  'hogwarts-battle.game-5': 5692000,
  'hogwarts-battle.game-6': 5978439,
  'hogwarts-battle.game-7': 8784407,
  'hogwarts-battle.monster-box-2': 954027,
  'hogwarts-battle.monster-box-3': 927433,
  'hogwarts-battle.monster-box-4': 1116266,
  'hogwarts-battle.monster-box-of-monsters': 2453829,
  'love-letter': 2634000,
  mysterium: 6971442,
  'one-night-werewolf': 2502525,
  'one-night-werewolf.daybreak': 1032325,
  'one-night-werewolf.vampire': 2051570,
  pandemic: 16445120,
  'poetry-for-neanderthals': 6026420,
  risk: 4367443,
  suspicion: 2596734,
  taboo: 1090523,
  'taco-goat-cheese-pizza': 2957951,
  'taco-vs-burrito': 1411822,
  'these-cards-will-get-you-drunk': 2141,
  'throw-throw-burrito': 6363935,
  'ticket-to-ride': 3560487,
  'ticket-to-ride.europe': 5634313,
  'truth-or-dare-tower': 2018,
  uno: 428292,
};

const hashOf = (what: string) => contentHash(new TextEncoder().encode(what));

/**
 * The seed's collection as the games answer gives it once the indexing run
 * has seen the files: each game's art at /art/<id>.webp and each rulebook at
 * /rules/<key>.pdf, with a size and a made-up hash. On this site's own paths,
 * which are the store's too.
 */
export const answeredWithFiles = (games: AnsweredGame[]): AnsweredGame[] =>
  games.map((g) => ({
    ...g,
    art: { url: `/art/${g.id}.webp`, hash: hashOf(`art ${g.id}`) },
    // The seed's games inside one have no keywords of their own: they take their game's.
    subgames: g.subgames.map((s) => ({ ...s, keywords: s.keywords ?? [] })),
    rulebooks: g.rulebooks.map((r) => ({
      ...r,
      url: `/rules/${r.key}.pdf`,
      size: SIZES[r.key] ?? 1_000_000,
      hash: hashOf(`pdf ${r.key}`),
    })),
  }));

/** The seed's collection as the games query answers it, files and all. Its group and kind are plain strings to TypeScript; the API holds them to the app's lists. */
export const ANSWERED = answeredWithFiles(seed.collection as AnsweredGame[]);

/** Every game, on the shelf and on its way, in the seed's order: what a slug or a name is looked up in. */
export const COLLECTION: Game[] = ANSWERED.map(collectionGame);

/** The games on the shelf, as `collection` in GamesProvider's value. */
export const SHELF: Game[] = ANSWERED.filter((g) => g.status === 'OWNED').map(collectionGame);

/** The games on their way, as `comingSoon`. */
export const COMING_SOON: Game[] = ANSWERED.filter((g) => g.status === 'ARRIVING').map(collectionGame);

/** Waits for a page with GamesProvider to have the collection in: its grey placeholders gone. */
export const collectionIn = () =>
  waitFor(() => expect(screen.queryByLabelText('Loading the collection')).not.toBeInTheDocument());

/** The games query still out, as on a first visit: nothing of it in yet. */
export const LOADING: Partial<GamesData> = {
  collection: [],
  comingSoon: [],
  collectionStatus: 'loading',
  loaded: false,
};

/** The games query settled with no answer, and none saved. */
export const FAILED: Partial<GamesData> = { collection: [], comingSoon: [], collectionStatus: 'failed', failed: true };
