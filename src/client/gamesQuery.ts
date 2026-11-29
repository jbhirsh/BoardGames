import { query, type Result } from './graphql';
import { GamesDocument, type GamesQuery } from '../gql/graphql';

// The games query (Query.games), which every page's collection waits for:
// asked by GamesProvider, and the first time sooner, as the page's code loads
// (main.tsx), since an ask from the provider's effect would wait for the
// whole first render. Over GET (query()), so the service worker keeps its
// last answer for offline use.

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
