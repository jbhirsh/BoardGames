import { answerOf, query, type Result } from './graphql';
import { ApprovedCardsDocument, GamesDocument, type ApprovedCardsQuery, type GamesQuery } from '../gql/graphql';

// The games query every page awaits, and the stored cards' beside it. The script in the page's head
// (index.html) asks for the games first, before the app's code arrives. main.tsx takes that answer, or
// asks if there is none, and asks for the cards. GamesProvider then awaits both. Both go over GET, so
// the service worker keeps them offline.

/** One ask; `fresh` waits for the network's answer rather than the service worker's saved one. */
export const askGames = (signal?: AbortSignal, fresh = false): Promise<Result<GamesQuery>> =>
  query(GamesDocument, {}, signal, { fresh });

/** The same for the stored cards, which only some pages wait for. */
export const askCards = (signal?: AbortSignal, fresh = false): Promise<Result<ApprovedCardsQuery>> =>
  query(ApprovedCardsDocument, {}, signal, { fresh });

let early: Promise<Result<GamesQuery>> | undefined;
let earlyCards: Promise<Result<ApprovedCardsQuery>> | undefined;

// The worker's cache of answers, and the cards' key in it. sw/shell.ts's GAMES and
// utils/offline.ts's CARDS_KEY say the same: a test holds them in step.
const ANSWERS = 'gameroom-games';
const CARDS_ANSWER = '/api/graphql?operationName=ApprovedCards';

/**
 * Saves the cards for the worker, if it has none. On the first visit after a deploy the old worker
 * is in charge. It never saves the cards, and the next visit may be offline.
 */
export async function keepCards(approvedCards: ApprovedCardsQuery['approvedCards']): Promise<void> {
  try {
    // No cache: no worker has saved anything, and the one taking control asks again itself.
    if (!('caches' in window) || !(await caches.has(ANSWERS))) return;
    const cache = await caches.open(ANSWERS);
    if (await cache.match(CARDS_ANSWER)) return;
    await cache.put(CARDS_ANSWER, Response.json({ data: { approvedCards } }));
  } catch {
    // Storage refused: the worker's own save is still to come.
  }
}

/** Asks now, ahead of the first render, unless the page's head already has: main.tsx calls it as the page loads. */
export function askGamesEarly(): void {
  const asked = window.gamesEarly;
  window.gamesEarly = undefined;
  early = asked ? answerOf<GamesQuery>(GamesDocument, asked) : askGames();
  earlyCards = askCards();
}

/** The early ask, once, for the provider's first ask; undefined after, or when none was made. */
export function takeEarlyGames(): Promise<Result<GamesQuery>> | undefined {
  const taken = early;
  early = undefined;
  return taken;
}

/** As takeEarlyGames, for the cards. */
export function takeEarlyCards(): Promise<Result<ApprovedCardsQuery>> | undefined {
  const taken = earlyCards;
  earlyCards = undefined;
  return taken;
}
