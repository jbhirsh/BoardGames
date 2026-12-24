import type { Game, WishlistItem } from '../data/types';

/**
 * The hero's moving row of box covers: which covers it shows, and where
 * each one leads in the list below. Kept apart from the component so the
 * choices are plain data a test can read.
 */
export interface HeroCover {
  /** The game's slug, or the wishlist entry's id: what the filters are checked against. */
  id: string;
  name: string;
  img: string;
  /** The element id of the game's card or row (`gameAnchor`, `wishAnchor`). */
  anchor: string;
}

/** The element id a collection game's card or list row carries. */
export function gameAnchor(slug: string): string {
  return `game-${slug}`;
}

/** The element id a wishlist entry's card or list row carries. */
export function wishAnchor(id: string): string {
  return `wish-${id}`;
}

/**
 * The favourite boxes the row opens on, which were the hero's whole shelf
 * before it moved. They also make up the still row shown to people who ask
 * for less motion.
 */
export const FAVOURITES = ['catan', 'azul', '7-wonders', 'codenames', 'pandemic', 'ticket-to-ride', 'dominion'];

/** How many covers the still row shows (fewer on a phone, by CSS). */
export const STILL_COUNT = FAVOURITES.length;

/** Seconds per cover, so speed is constant; about 38px/s on desktop (50 read as busy). */
export const SECONDS_PER_COVER = 3.2;

/**
 * Stored box art (#384) the worker saves for offline (wantCovers): art/ files or drawn icons, not
 * external links.
 */
const bundled = (img: string | undefined): img is string =>
  img !== undefined && /^((https:\/\/[^/]+)?\/art\/[^/]+\.webp|\/deck-icons\/[^/]+\.svg)$/.test(img);

/**
 * Collection games with art on this site, favourites first; missing or external art stays out
 * rather than blank.
 */
export function ownCovers(games: readonly Game[]): HeroCover[] {
  const rank = (g: Game) => {
    const i = FAVOURITES.indexOf(g.slug);
    return i === -1 ? FAVOURITES.length : i;
  };
  return [...games]
    .sort((a, b) => rank(a) - rank(b))
    .flatMap((g) => (bundled(g.img) ? [{ id: g.slug, name: g.name, img: g.img, anchor: gameAnchor(g.slug) }] : []));
}

/**
 * Wishlist entries with bundled art, in order. External BGG thumbnails load late or fail offline,
 * so they're excluded; their cards remain.
 */
export function wantCovers(items: readonly WishlistItem[]): HeroCover[] {
  return items.flatMap((w) =>
    bundled(w.img) ? [{ id: w.id, name: w.name, img: w.img, anchor: wishAnchor(w.id) }] : [],
  );
}
