// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { SHELF } from './helpers/collection';
import { WISHLIST } from './helpers/wishlist';
import type { WishlistItem } from '../data/types';
import { FAVOURITES, STILL_COUNT, gameAnchor, ownCovers, wantCovers, wishAnchor } from '../utils/heroCovers';

describe('ownCovers', () => {
  it("holds every game once, the favourites first in their order, then the collection's", () => {
    const covers = ownCovers(SHELF);
    expect(covers).toHaveLength(SHELF.length);
    expect(covers.slice(0, FAVOURITES.length).map((c) => c.id)).toEqual(FAVOURITES);
    const rest = SHELF.filter((g) => !FAVOURITES.includes(g.slug)).map((g) => g.slug);
    expect(covers.slice(FAVOURITES.length).map((c) => c.id)).toEqual(rest);
  });

  it("gives each cover its game's name, box art and card anchor", () => {
    const catan = SHELF.find((g) => g.slug === 'catan')!;
    expect(ownCovers(SHELF)[0]).toEqual({ id: 'catan', name: catan.name, img: catan.img, anchor: 'game-catan' });
  });

  it('leaves out a game with no art in this build, or art served from elsewhere, rather than a blank tile', () => {
    const [first, second, ...rest] = SHELF;
    const noArt = { ...first, img: undefined };
    const covers = ownCovers([noArt, { ...second, img: 'https://cf.geekdo-images.com/x/pic1.jpg' }, ...rest]);
    expect(covers.map((c) => c.id)).not.toContain(first.slug);
    expect(covers.map((c) => c.id)).not.toContain(second.slug);
    expect(covers).toHaveLength(SHELF.length - 2);
  });

  it('takes only a whole file name under art/, as a webp', () => {
    const [first, second, third, ...rest] = SHELF;
    const covers = ownCovers([
      { ...first, img: '/art/x.webp.exe' },
      { ...second, img: '/art/x.webp?v=2' },
      { ...third, img: '/art/x.webp' },
      ...rest,
    ]);
    expect(covers.map((c) => c.id)).not.toContain(first.slug);
    expect(covers.map((c) => c.id)).not.toContain(second.slug);
    expect(covers.map((c) => c.id)).toContain(third.slug);
  });

  it('keeps a still row of the favourites', () => {
    expect(STILL_COUNT).toBe(FAVOURITES.length);
  });
});

describe('wantCovers', () => {
  const entry = (id: string, img?: string): WishlistItem => ({ ...WISHLIST[0], id, name: id.toUpperCase(), img });

  it("takes the entries with bundled art, in the wishlist's order", () => {
    const store = 'https://store1.public.blob.vercel-storage.com';
    const covers = wantCovers([entry('a', `${store}/art/a-0123456789ab.webp`), entry('b'), entry('c', '/art/c.webp')]);
    expect(covers).toEqual([
      { id: 'a', name: 'A', img: `${store}/art/a-0123456789ab.webp`, anchor: 'wish-a' },
      { id: 'c', name: 'C', img: '/art/c.webp', anchor: 'wish-c' },
    ]);
  });

  it('leaves out a suggestion whose art is a BoardGameGeek thumbnail, and art at the path the site served it at before the files moved', () => {
    expect(wantCovers([entry('s', 'https://cf.geekdo-images.com/x/pic1.jpg')])).toEqual([]);
    expect(
      wantCovers([entry('o', '/images/wishlist/o.webp'), entry('p', 'https://x.example/other/art/p.webp')]),
    ).toEqual([]);
  });

  it('covers every compiled-in entry that has art', () => {
    expect(wantCovers(WISHLIST).map((c) => c.id)).toEqual(WISHLIST.filter((w) => w.img).map((w) => w.id));
  });
});

describe('anchors', () => {
  it("names a game's card and a wishlist entry's apart", () => {
    expect(gameAnchor('azul')).toBe('game-azul');
    expect(wishAnchor('azul')).toBe('wish-azul');
  });
});
