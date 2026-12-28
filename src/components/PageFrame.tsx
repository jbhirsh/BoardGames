import { Suspense, type ReactNode } from 'react';
import { useLocation, useParams, type Params } from 'react-router';
import { useGames } from '../context/useGames';
import type { GamesData } from '../context/gamesContextValue';
import BackLink from './BackLink';
import { isDeck } from '../utils/filterGames';
import { findGame } from '../utils/subPages';
import { pageClass } from './sharedClasses';

interface Props {
  /** What shows while the page's code loads: its header in grey (RouteFallback). */
  fallback: ReactNode;
  /**
   * Whether the address opens the page (utils/subPages.ts), from its params
   * and the games query's answer as it stands. Where it doesn't, the page's
   * code draws its full-screen not-found page, with no frame.
   */
  opens?: (params: Params, games: GamesData) => boolean;
  /** Where Back goes from a page under another; the collection without it. */
  back?: { to: string; label: string };
  /** The page, loaded on first open (lazyPages.ts). */
  children: ReactNode;
}

/**
 * Every non-home page's frame: column, Back link, Suspense page. Back stays
 * outside Suspense: swapping links broke presses spanning both.
 */
export default function PageFrame({ fallback, opens, back, children }: Props) {
  const params = useParams();
  const location = useLocation();
  const games = useGames();
  if (opens && !opens(params, games)) return <Suspense fallback={null}>{children}</Suspense>;
  // A game inside the Card Deck goes back to the deck.
  const game =
    location.pathname.startsWith('/rules/') && params.part !== undefined ? findGame(games, params.slug) : undefined;
  const deck = game !== undefined && isDeck(game.subgames) ? game : undefined;
  return (
    <div className={pageClass}>
      {/* A block of its own. As a flex item on a won pad, the link sat 2px higher. */}
      <div>{deck ? <BackLink to={`/rules/${deck.slug}`} label={deck.name} /> : <BackLink {...back} />}</div>
      <Suspense fallback={fallback}>{children}</Suspense>
    </div>
  );
}
