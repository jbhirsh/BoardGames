// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { collectionWithBgg, indexBgg, toWishlistItem, type ListedGame } from '../utils/bggInfo';
import type { Game } from '../data/types';

describe('BoardGameGeek honours', () => {
  const game = { slug: 'g', name: 'G', bgg: 7 } as unknown as Game;
  it('marks the owner’s own honours as such, and leaves the mark off the rest', () => {
    const info = indexBgg([
      {
        bggId: 7,
        honours: [
          { name: 'Mine', year: 2020, result: 'Winner', own: true },
          { name: 'Theirs', year: 2019, result: 'Nominee', own: false },
          { name: 'Plain', result: 'Nominee' },
        ],
      },
    ]);
    const [out] = collectionWithBgg([game], info);
    expect(out?.awards).toEqual([
      { name: 'Mine', year: 2020, result: 'Winner', own: true },
      { name: 'Theirs', year: 2019, result: 'Nominee' },
      { name: 'Plain', result: 'Nominee' },
    ]);
    expect(out?.awards?.[1]).not.toHaveProperty('own');
  });
});

describe('toWishlistItem box art edge', () => {
  const listed: ListedGame = {
    id: 'w',
    name: 'W',
    source: 'OWNER',
    note: '',
    minPlayers: 1,
    maxPlayers: 2,
    minutes: 30,
    description: 'D.',
    keywords: [],
  };
  it('takes the art’s edge colour, and none where there is none', () => {
    expect(toWishlistItem({ ...listed, art: { url: '/a.webp', edge: '#123456' } }, new Map())).toMatchObject({
      img: '/a.webp',
      imgEdge: '#123456',
    });
    const bare = toWishlistItem({ ...listed, art: { url: '/a.webp' } }, new Map());
    expect(bare).not.toHaveProperty('imgEdge');
    expect(toWishlistItem({ ...listed, art: { url: '/a.webp', edge: null } }, new Map())).not.toHaveProperty('imgEdge');
  });
});
