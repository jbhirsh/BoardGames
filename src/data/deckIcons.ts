/**
 * The icons of the games inside the Card Deck, and the Card Deck's own (a fan of cards on a green tile, in place of its box photo), one 96px tile each in the
 * game's own colour (public/deck-icons/<slug>.svg). Drawn as flat shapes,
 * with each icon's ink centred in its tile. Every game in the deck has one.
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

/** The picture a game's card or pop-up shows for the page it is on: the game inside it's own box art, or a Card Deck game's icon, else the game's box art. */
export function pageArt(
  game: { slug: string; img?: string },
  sub: { slug: string; img?: string } | undefined,
): string | undefined {
  return sub?.img || (game.slug === 'card-deck' && sub && deckIconUrl(sub.slug)) || game.img;
}
