/**
 * Icons for Card Deck games and the deck (fan on green). 96px tiles in game colors
 * (public/deck-icons/<slug>.svg), flat, ink centered. Every deck game has one.
 */
const DECK_ICONS = {
  'card-deck': '#1f7a5c',
  'crazy-eights': '#7a4fb5',
  'egyptian-ratscrew': '#a65a2a',
  euchre: '#2f6fb3',
  'go-fish': '#1f8fa8',
  golf: '#3b8a3f',
  hearts: '#c23b4a',
  klondike: '#6a5d9e',
  president: '#b8860b',
  rummy: '#2f8f6b',
  spades: '#2b2f3a',
  speed: '#d0561f',
  spoons: '#5a7b8c',
} as const;

/** The address of a game inside the deck's icon, or undefined for a game not in the deck. */
export function deckIconUrl(sub: string): string | undefined {
  return sub in DECK_ICONS ? `/deck-icons/${sub}.svg` : undefined;
}

/** The colour of a game's icon tile, which the pop-up's backdrop takes as it does the box art's edge colour. */
export function deckIconEdge(sub: string): string | undefined {
  return DECK_ICONS[sub as keyof typeof DECK_ICONS];
}

/** A card or pop-up's picture: the inner game's box art or Card Deck icon, else the game's. */
export function pageArt(
  game: { slug: string; img?: string },
  sub: { slug: string; img?: string } | undefined,
): string | undefined {
  return sub?.img || (game.slug === 'card-deck' && sub && deckIconUrl(sub.slug)) || game.img;
}
