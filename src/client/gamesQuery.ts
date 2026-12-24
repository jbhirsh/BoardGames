import { query, type Result } from './graphql';
import { GamesDocument, type GamesQuery } from '../gql/graphql';

// The games query every page awaits: asked by GamesProvider, first at code
// load (main.tsx) to skip first render. Over GET, so the service worker keeps
// it offline.

/** One ask; `fresh` waits for the network's answer rather than the service worker's saved one. */
export const askGames = (signal?: AbortSignal, fresh = false): Promise<Result<GamesQuery>> =>
  query(GamesDocument, {}, signal, { fresh });

let early: Promise<Result<GamesQuery>> | undefined;

/** Asks now, ahead of the first render: main.tsx calls it as the page loads. */
export function askGamesEarly(): void {
  early = askGames();
}

/** The early ask, once, for the provider's first ask; undefined after, or when none was made. */
export function takeEarlyGames(): Promise<Result<GamesQuery>> | undefined {
  const taken = early;
  early = undefined;
  return taken;
}
