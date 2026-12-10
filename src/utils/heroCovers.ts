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

/**
 * Seconds each cover takes to pass, so the row moves at one calm speed
 * whatever its length: the lap is this times the number of covers. About
 * 38px a second at the desktop size (three quarters of the 50px a second
 * it was, which still read as busy).
 */
export const SECONDS_PER_COVER = 3.2;

/**
 * Box art in the site's own storage (#384), which the service worker saves
 * once the games answer is in, so it shows offline (see wantCovers): a file
 * under art/, at the store or on this site, or an icon the site draws
 * itself (the Card Deck's). Not a link to another server.
 */
const bundled = (img: string | undefined): img is string =>
  img !== undefined && /^((https:\/\/[^/]+)?\/art\/[^/]+\.webp|\/deck-icons\/[^/]+\.svg)$/.test(img);

/**
 * Every game in the collection with its art served from this site, the
 * favourites first and the rest in the collection's order. A game whose art
 * this build lacks, or that the database points elsewhere, stays out of the
 * row, as the wishlist's thumbnails do, rather than leave a blank tile.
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
 * The wishlist entries with box art bundled with the site, in the
 * wishlist's order. An approved friend suggestion's art is a BoardGameGeek
 * thumbnail on another server: it would load late, or not at all offline,
 * and leave a blank tile gliding past, so those (and entries with no art)
 * stay out of the row. They still have their cards in the list.
 */
export function wantCovers(items: readonly WishlistItem[]): HeroCover[] {
  return items.flatMap((w) =>
    bundled(w.img) ? [{ id: w.id, name: w.name, img: w.img, anchor: wishAnchor(w.id) }] : [],
  );
}
