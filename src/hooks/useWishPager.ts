import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { WishlistItem } from '../data/types';
import type { PagerControls } from './useVersionPager';
import { must } from '../../shared/must.ts';

/** What the wishlist's pager shows: the entry, or one of the other games in its family. */
export interface WishPager extends PagerControls {
  /** The page shown: its text, art, facts and vote are the ones the entry wears. */
  shown: WishlistItem;
}

/**
 * A wishlist family's pages (wishFamilies.ts): own game, then others, with the version dots and
 * arrows. `startAt` is the opening id.
 */
function useWishPager(pages: readonly WishlistItem[], startAt?: string): WishPager {
  const [page, setPage] = useState(() =>
    Math.max(
      0,
      pages.findIndex((p) => p.id === startAt),
    ),
  );
  const count = pages.length;
  const at = Math.min(page, count - 1);
  return {
    name: must(pages[0]).name,
    fitting: pages.slice(1),
    pages: count,
    at,
    shown: must(pages[at]),
    go: (to) => setPage((to + count) % count),
  };
}

/** What a card, row or line needs to turn through a family: its pages and the votes they hold. */
export interface WishFamily {
  pages: readonly WishlistItem[];
  counts: Readonly<Record<string, number>>;
  myVotes: ReadonlySet<string>;
}

/**
 * The listed entry: pager, current page and its vote (the entry's `voteCount` and `voted` without
 * family).
 */
export function useWishEntry(
  item: WishlistItem,
  voteCount: number,
  voted: boolean,
  family?: WishFamily,
  startAt?: string,
) {
  const pager = useWishPager(family?.pages ?? [item], startAt);
  const page = pager.shown;
  return {
    pager,
    item: page,
    voteCount: family ? (family.counts[page.id] ?? 0) : voteCount,
    voted: family ? family.myVotes.has(page.id) : voted,
  };
}

/** The family each entry stands for, by its id, with the votes its pages hold; a game alone has none. */
export function wishFamilies(
  pagesOf: ReadonlyMap<string, readonly WishlistItem[]>,
  counts: Readonly<Record<string, number>>,
  myVotes: ReadonlySet<string>,
): ReadonlyMap<string, WishFamily> {
  return new Map([...pagesOf].map(([id, pages]) => [id, { pages, counts, myVotes }]));
}

/**
 * A wish page's family pager: replaces history, so Back still leaves the wishlist. `current` is the
 * open id.
 */
export function useWishPageRoute(pages: readonly WishlistItem[], current: string): PagerControls {
  const navigate = useNavigate();
  const at = Math.max(
    0,
    pages.findIndex((p) => p.id === current),
  );
  return {
    name: must(pages[0]).name,
    fitting: pages.slice(1),
    pages: pages.length,
    at,
    go: (to) => void navigate(`/wish/${must(pages[(to + pages.length) % pages.length]).id}`, { replace: true }),
  };
}
