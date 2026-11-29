import { screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import seed from '../../../data/seed.json';
import { collectionGame, type AnsweredGame } from '../../data/collection';
import type { GamesData } from '../../context/gamesContextValue';
import type { Game } from '../../data/types';

// The collection the tests render: data/seed.json's, the games query's
// answer as e2e stubs it too, through the client's own adapter
// (src/data/collection.ts), split by status as GamesProvider splits it.

/** The seed's collection as the games query answers it. Its group and kind are plain strings to TypeScript; the API holds them to the app's lists. */
export const ANSWERED = seed.collection as AnsweredGame[];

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
