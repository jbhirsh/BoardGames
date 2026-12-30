// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Game } from '../data/types';
import type { ShelfGame } from '../utils/playStats';
import {
  boxId,
  boxSide,
  dustPile,
  grainAcross,
  grainDown,
  motes,
  packShelves,
  puffs,
  seedOf,
  specks,
  type Shelf,
} from '../utils/shelfLayout';

const box = (slug: string, dust: ShelfGame['dust'] = 4, mins = 60): ShelfGame => ({
  game: { slug, name: slug, mins } as Game,
  last: null,
  months: null,
  dust,
});
/** `n` never-logged long games. */
const boxes = (n: number, dust: ShelfGame['dust'] = 4) => Array.from({ length: n }, (_, i) => box(`game-${i}`, dust));

describe('a box', () => {
  it('is sized by how long its game takes, each a little different', () => {
    expect(seedOf('')).toBe(7);
    expect(seedOf('a')).toBe(7 * 31 + 97);
    expect(seedOf('azul')).toBe(1001);
    const extra = seedOf('azul') % 15;
    expect([15, 20, 21, 45, 46, 240].map((m) => boxSide(m, 'azul') - extra)).toEqual([58, 58, 80, 80, 92, 92]);
    expect(boxId('azul')).toBe('shelf-box-azul');
  });
});

/** A shelf's boxes stand apart inside `width`, and the next shelf's first box had no room on it. */
function expectFilled(shelf: Shelf, after: Shelf | undefined, width: number) {
  let end = 0;
  for (const b of shelf.boxes) {
    expect(b.left).toBeGreaterThanOrEqual(end === 0 ? 0 : end + 7.9);
    end = b.left + b.side + 8;
  }
  expect(end).toBeLessThanOrEqual(width + 0.1);
  if (shelf.ornament) expect(shelf.ornament.left).toBeGreaterThanOrEqual(end + 7.9);
  // The next shelf's first box didn't fit here.
  const next = after?.boxes[0];
  const used = shelf.boxes.reduce((n, b) => n + b.side + 16, -8);
  if (next) expect(used + 8 + next.side + 8).toBeGreaterThan(width);
}

describe('packing the shelves', () => {
  it('fills each shelf and never past its end', () => {
    for (const width of [232, 262, 342, 820]) {
      const shelves = packShelves(boxes(12), width, 'dusty');
      expect(shelves.flatMap((s) => s.boxes.map((b) => b.item.game.slug))).toEqual(boxes(12).map((b) => b.game.slug));
      for (const [at, shelf] of shelves.entries()) expectFilled(shelf, shelves[at + 1], width);
    }
  });

  it('holds a box that fits to the pixel', () => {
    const [a, b] = boxes(2);
    const width = boxSide(60, a.game.slug) + 8 + 8 + boxSide(60, b.game.slug) + 8;
    expect(packShelves([a, b], width, 'dusty')).toHaveLength(1);
    expect(packShelves([a, b], width - 1, 'dusty')).toHaveLength(2);
  });

  it('starts a new shelf at a new depth of dust, unless the games are A to Z', () => {
    const games = [box('a', 4), box('b', 4), box('c', 1)];
    expect(packShelves(games, 800, 'dusty').map((s) => [s.boxes.length, s.dust])).toEqual([
      [2, 4],
      [1, 1],
    ]);
    expect(packShelves(games, 800, 'fresh')).toHaveLength(2);
    expect(packShelves(games, 800, 'az').map((s) => [s.boxes.length, s.dust])).toEqual([[3, 3]]);
  });

  it('is as tall as its tallest box, top face and all', () => {
    const [shelf] = packShelves([box('a', 4, 60), box('b', 4, 10)], 800, 'dusty');
    expect(shelf.tallest).toBe(boxSide(60, 'a') + 8);
  });

  it('puts a spider in the first dusty gap alone, then a candle and dice in turn', () => {
    const one = (i: number, dust: ShelfGame['dust']) => box(`s${i}`, dust);
    const kinds = (list: ShelfGame[], width = 190) => packShelves(list, width, 'dusty').map((s) => s.ornament?.kind);
    expect(kinds([one(0, 2), one(1, 3), one(2, 4), one(3, 1), one(4, 0)])).toEqual([
      'candle',
      'spider',
      'candle',
      'dice',
      'candle',
    ]);
    const side = boxSide(60, 's1');
    // Room for a candle needs 8 + 44 px past the box, and a spider 8 + 58.
    expect(kinds([one(1, 4)], side + 8 + 8 + 58)).toEqual(['spider']);
    expect(kinds([one(1, 4)], side + 8 + 8 + 57)).toEqual(['candle']);
    expect(kinds([one(1, 4)], side + 8 + 8 + 44)).toEqual(['candle']);
    expect(kinds([one(1, 4)], side + 8 + 8 + 43)).toEqual([undefined]);
    expect(packShelves([one(1, 4)], 190, 'dusty')[0].ornament).toEqual({ kind: 'spider', left: 132 });
    expect(packShelves([one(1, 0)], 190, 'dusty')[0].ornament).toEqual({ kind: 'candle', left: 146 });
  });

  it('spreads the boxes along the shelf, but never far apart', () => {
    const lefts = (width: number) => packShelves(boxes(3), width, 'dusty')[0].boxes.map((b) => b.left);
    const [a, b, c] = boxes(3).map((g) => boxSide(60, g.game.slug));
    const tight = a + b + c + 24 + 16;
    expect(lefts(tight + 20)).toEqual([0, a + 8 + 18, a + b + 16 + 36]);
    expect(lefts(1500)).toEqual([0, a + 8 + 36, a + b + 16 + 72]);
    // With a candle, the room is shared with it.
    const [shelf] = packShelves(boxes(3, 1), tight + 8 + 44 + 9, 'dusty');
    expect(shelf.boxes.map((x) => x.left)).toEqual([0, a + 8 + 11, a + b + 16 + 22]);
  });

  it('leans a few boxes on a neighbour, never on nothing', () => {
    const leaning = (want: number) =>
      Array.from({ length: 400 }, (_, i) => `g${i}`).find((slug) => seedOf(slug) % 7 === want)!;
    const [right, left, upright] = [leaning(1), leaning(4), leaning(2)];
    const leans = (...slugs: string[]) =>
      packShelves(
        slugs.map((s) => box(s)),
        1200,
        'dusty',
      )[0].boxes.map((b) => b.lean);
    expect(leans(right, left, upright)).toEqual([1.8, -1.8, 0]);
    expect(leans(left, upright, right)).toEqual([0, 0, 0]);
    expect(packShelves([box(right)], 1200, 'dusty')[0].boxes[0].seed).toBe(seedOf(right));
  });
});

// Each drawing exactly, as nothing about it is random: a change to one is a change to the page.
describe('the drawings', () => {
  it('scatter dust, and pile it higher the longer a game waits', () => {
    expect(specks(5, 0)).toBe('');
    expect(specks(5, 4)).toMatchInlineSnapshot(`"M89 21.4h.1M77.9 41.2h.1M66.1 98.9h.1M22.2 88.2h.1"`);
    expect(dustPile(3, 1)).toMatchInlineSnapshot(
      `"M0 11Q5 4.9 10 6.3Q15 6 20 4.9Q25 5.5 30 4.6Q35 6.8 40 5.9Q45 6.9 50 4.8Q55 4.8 60 5Q65 4.7 70 5Q75 6.9 80 5.9Q85 6.3 90 6.1Q95 6.6 100 5.7Q95 11.2 90 10.5Q85 12.3 80 10.9Q75 11.6 70 11.9Q65 11.2 60 11.1Q55 11.1 50 11.6Q45 11.5 40 11.8Q35 11.5 30 12Q25 12.1 20 10.6Q15 11.8 10 11.1Q5 11.6 0 10.6z"`,
    );
    expect(dustPile(3, 4)).toMatchInlineSnapshot(
      `"M0 11Q5 2.2 10 4.8Q15 3.3 20 3.4Q25 2.8 30 3.1Q35 4.1 40 4.4Q45 4.2 50 3.3Q55 2.1 60 3.5Q65 2 70 3.5Q75 4.2 80 4.4Q85 3.6 90 4.6Q95 3.9 100 4.2Q95 11.6 90 10.5Q85 16.2 80 10.9Q75 13.2 70 11.9Q65 12 60 11.1Q55 11.3 50 11.6Q45 12.9 40 11.8Q35 12.8 30 12Q25 15.2 20 10.6Q15 14 10 11.1Q5 13.4 0 10.6z"`,
    );
  });

  it('grain the wood', () => {
    expect(grainAcross(3, 386, 27, 3)).toMatchInlineSnapshot(
      `"M88.4 14.3c78.6 -2 157.2 -1.9 262 1.1M28.5 2.8c57.7 -1.4 115.4 2.5 192.3 1.3M103.1 23.4c52.7 -0.3 105.4 -2.4 175.6 -2.2"`,
    );
    expect(grainDown(8, 14, 2600, 3)).toMatchInlineSnapshot(
      `"M6.2 428.1c0.1 382.7 -0.9 765.3 -0.4 1275.6M7 399.3c1.1 374.9 0.4 749.8 -1.2 1249.7M5.1 436.4c1.7 500.2 -0.7 1000.3 0.1 1667.2"`,
    );
  });

  it('blow a cloud, then flecks, and hang motes in the light', () => {
    const cloud = puffs();
    expect(cloud).toHaveLength(44);
    expect(cloud.filter((p) => p.cloud)).toHaveLength(18);
    expect([cloud[0], cloud[17], cloud[18], cloud[43]]).toMatchInlineSnapshot(`
      [
        {
          "cloud": true,
          "dx": 120.2,
          "dy": 4.5,
          "seconds": 1.1,
          "size": 48.9,
          "x": 52.3,
          "y": 9.2,
        },
        {
          "cloud": true,
          "dx": 54.9,
          "dy": -14.3,
          "seconds": 1.9,
          "size": 23.6,
          "x": 62.4,
          "y": 25.7,
        },
        {
          "cloud": false,
          "dx": 58.3,
          "dy": 14.8,
          "seconds": 1.9,
          "size": 2.6,
          "x": 57.1,
          "y": 50.8,
        },
        {
          "cloud": false,
          "dx": 63.1,
          "dy": -35.6,
          "seconds": 1.7,
          "size": 5.7,
          "x": 42.2,
          "y": 60.1,
        },
      ]
    `);
    expect(motes()).toHaveLength(16);
    expect(motes().slice(0, 2)).toMatchInlineSnapshot(`
      [
        {
          "seconds": 14.3,
          "size": 2.9,
          "x": 48.9,
          "y": 498.7,
        },
        {
          "seconds": 10.6,
          "size": 2.9,
          "x": 79.9,
          "y": 499,
        },
      ]
    `);
  });
});
