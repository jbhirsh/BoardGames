import { useState } from 'react';
import type { Game, SubGame } from '../data/types';
import { useItemFilter } from '../context/useFilter';
import { deckLine, fittingSubgames } from '../utils/subgames';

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
 * A game's pages: itself, then each inner game fitting the filters; card, line and row page alike.
 * `startAt` names the one to open.
 */
export function useVersionPager(game: Game, startAt?: string): VersionPager {
  const filter = useItemFilter();
  const fitting = game.subgames ? fittingSubgames(game.subgames, filter) : [];
  // A pop-up opens on the page its card was on, named by the game inside it (none: the game).
  const [page, setPage] = useState(() => fitting.findIndex((s) => s.name === startAt) + 1);
  const pages = fitting.length + 1;
  const at = Math.min(page, pages - 1);
  const cur = at > 0 ? fitting[at - 1] : undefined;
  const line = game.subgames ? deckLine(game.subgames, filter) : null;
  return {
    name: game.name,
    fitting,
    pages,
    at,
    cur,
    shown: cur ?? (line ? { ...game, short: line } : game),
    go: (to) => setPage((to + pages) % pages),
  };
}
