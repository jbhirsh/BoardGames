import { useState } from 'react';
import type { Game, SubGame } from '../data/types';
import { useItemFilter } from '../context/useFilter';
import { fittingSubgames } from '../utils/subgames';

/** What the dots and arrows over a picture need of a pager, a collection game's or a wishlist family's. */
export interface PagerControls {
  /** The first page's label. */
  name: string;
  /** The other pages, whose names label the rest. */
  fitting: readonly { name: string }[];
  pages: number;
  /** The page shown, 0 for the first. */
  at: number;
  go: (to: number) => void;
}

/** What the pager shows: the game, or one of the games inside it that fit the filters. */
export interface VersionPager extends PagerControls {
  /** The games inside it that fit the filters: pages 2 on. */
  fitting: SubGame[];
  /** The game inside it that is shown, or undefined on the first page. */
  cur: SubGame | undefined;
  /** What its text shows: the game inside it, or the game. */
  shown: Game | SubGame;
}

/**
 * A game's pages: itself, then each game inside it (an expansion, a version)
 * that fits the filters. Card, line and row all page the same way, so a game
 * with more than one version can be flipped through wherever it is listed.
 * `startAt` is the name of the game inside it to open on.
 */
export function useVersionPager(game: Game, startAt?: string): VersionPager {
  const filter = useItemFilter();
  const fitting = game.subgames ? fittingSubgames(game.subgames, filter) : [];
  // A pop-up opens on the page its card was on, named by the game inside it (none: the game).
  const [page, setPage] = useState(() => fitting.findIndex((s) => s.name === startAt) + 1);
  const pages = fitting.length + 1;
  const at = Math.min(page, pages - 1);
  const cur = at > 0 ? fitting[at - 1] : undefined;
  return {
    name: game.name,
    fitting,
    pages,
    at,
    cur,
    shown: cur ?? game,
    go: (to) => setPage((to + pages) % pages),
  };
}
