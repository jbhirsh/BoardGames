import { useContext, useMemo } from 'react';
import type { Game } from '../data/types';
import { GamesContext, type GamesData } from './gamesContextValue';

/** The games query's answer: the wishlist, and the collection with BoardGameGeek's data (GamesProvider). */
export function useGames(): GamesData {
  return useContext(GamesContext);
}

/** Every game we own: on the shelf and on its way. Empty until the games query brings them. */
export function useOwnedGames(): readonly Game[] {
  const { collection, comingSoon } = useGames();
  return useMemo(() => [...collection, ...comingSoon], [collection, comingSoon]);
}
