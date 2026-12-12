// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deckIconEdge, deckIconUrl, pageArt } from '../data/deckIcons';

const ICONS = [
  'crazy-eights',
  'egyptian-ratscrew',
  'euchre',
  'go-fish',
  'golf',
  'hearts',
  'klondike',
  'president',
  'rummy',
  'spades',
  'speed',
  'spoons',
];

describe('the Card Deck games’ icons', () => {
  it.each(ICONS)('%s has an icon file at its address', (sub) => {
    const url = deckIconUrl(sub)!;
    expect(url).toBe(`/deck-icons/${sub}.svg`);
    expect(existsSync(`${import.meta.dirname}/../../public${url}`)).toBe(true);
  });

  it('has none for a game that is not in the deck', () => {
    expect(deckIconUrl('nope')).toBeUndefined();
  });
});

describe('the backdrop behind an icon', () => {
  it.each(ICONS)("is %s's own tile colour", (sub) => {
    const svg = readFileSync(`${import.meta.dirname}/../../public/deck-icons/${sub}.svg`, 'utf8');
    expect(svg).toContain(`<rect width="96" height="96" fill="${deckIconEdge(sub)}"`);
  });

  it('is none for a game not in the deck', () => {
    expect(deckIconEdge('nope')).toBeUndefined();
  });
});

describe('the picture for a page', () => {
  const deck = { slug: 'card-deck', img: '/art/deck.webp' };
  it("is a deck game's icon, the deck's art for a game not in it, and the game's own art elsewhere", () => {
    expect(pageArt(deck, { slug: 'hearts' })).toBe('/deck-icons/hearts.svg');
    expect(pageArt(deck, { slug: 'nope' })).toBe('/art/deck.webp');
    expect(pageArt(deck, undefined)).toBe('/art/deck.webp');
    expect(pageArt({ slug: 'catan', img: '/art/catan.webp' }, { slug: 'hearts' })).toBe('/art/catan.webp');
  });
  it("is a game inside one's own box art before anything else", () => {
    expect(pageArt(deck, { slug: 'hearts', img: '/art/own.webp' })).toBe('/art/own.webp');
    expect(pageArt({ slug: 'catan', img: '/art/catan.webp' }, { slug: 'x', img: '/art/x.webp' })).toBe('/art/x.webp');
  });
});
