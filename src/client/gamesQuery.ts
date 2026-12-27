import { answerOf, query, type Result } from './graphql';
import { GamesDocument, type GamesQuery } from '../gql/graphql';

// The games query every page awaits. The script in the page's head (index.html) asks first, before the
// app's code arrives. main.tsx takes that answer, or asks if there is none. GamesProvider then awaits it.
// Over GET, so the service worker keeps it offline.

/** One ask; `fresh` waits for the network's answer rather than the service worker's saved one. */
export const askGames = (signal?: AbortSignal, fresh = false): Promise<Result<GamesQuery>> =>
  query(GamesDocument, {}, signal, { fresh });

let early: Promise<Result<GamesQuery>> | undefined;

/** Asks now, ahead of the first render, unless the page's head already has: main.tsx calls it as the page loads. */
export function askGamesEarly(): void {
  const asked = window.gamesEarly;
  window.gamesEarly = undefined;
  early = asked ? answerOf<GamesQuery>(GamesDocument, asked) : askGames();
}

/** The early ask, once, for the provider's first ask; undefined after, or when none was made. */
export function takeEarlyGames(): Promise<Result<GamesQuery>> | undefined {
  const taken = early;
  early = undefined;
  return taken;
}
