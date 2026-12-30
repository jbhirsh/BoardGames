/**
 * How the dusty shelf is drawn: each box's size and place, and the grain, dust and cobwebs as SVG
 * paths. The same game always gets the same marks. Pure.
 */

import type { ShelfGame, ShelfSort } from './playStats';
import { must } from '../../shared/must.ts';

/** A small seeded generator, 0 to 1, so nothing here changes between two draws. */
function seeded(seed: number): () => number {
  let s = seed * 7919 + 17;
  return () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
}

/** A number for a game's marks, from its id. */
export const seedOf = (slug: string): number => [...slug].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);

const one = (n: number) => Math.round(n * 10) / 10;

/** A box's side in px: a quick game's is small, a long one's big, and few match. */
export function boxSide(mins: number, slug: string): number {
  const base = mins <= 20 ? 58 : mins <= 45 ? 80 : 92;
  return base + (seedOf(slug) % 15);
}

/** The gap between boxes, and the box's own top and side faces, in px. */
const GAP = 8;
export const DEPTH = 8;
/** Boxes on a loose shelf stand no further apart than this. */
const LOOSEST = 36;

/** What stands in a shelf's spare room. */
export type Ornament = 'spider' | 'candle' | 'dice';
const ORNAMENT_WIDTH: Record<Ornament, number> = { spider: 58, candle: 44, dice: 44 };

export interface PlacedBox {
  item: ShelfGame;
  seed: number;
  side: number;
  /** From the shelf's left end, in px. */
  left: number;
  /** How far it leans, in degrees. */
  lean: number;
}

export interface Shelf {
  boxes: PlacedBox[];
  ornament: { kind: Ornament; left: number } | null;
  /** The tallest box, in px, its top face included. */
  tallest: number;
  /** The boxes' mean dust, 0 to 4. */
  dust: number;
}

/** The games in rows that fit `width`. A new depth of dust starts a new shelf, unless sorted A to Z. */
function rowsOf(games: readonly ShelfGame[], width: number, sort: ShelfSort) {
  const rows: { item: ShelfGame; side: number }[][] = [];
  let used = 0;
  for (const item of games) {
    const side = boxSide(item.game.mins, item.game.slug);
    const row = rows.at(-1);
    const full = used + GAP + side + DEPTH > width;
    if (!row || full || (sort !== 'az' && must(row[0]).item.dust !== item.dust)) {
      rows.push([{ item, side }]);
      used = side + DEPTH;
    } else {
      row.push({ item, side });
      used += GAP + side + DEPTH;
    }
  }
  return rows;
}

/** The boxes on shelves `width` px wide, spread along each, with something in the room left over. */
export function packShelves(games: readonly ShelfGame[], width: number, sort: ShelfSort): Shelf[] {
  let spiders = 0;
  return rowsOf(games, width, sort).map((row, at) => {
    const dust = row.reduce((n, b) => n + b.item.dust, 0) / row.length;
    const taken = row.reduce((n, b) => n + b.side + DEPTH + GAP, 0);
    const fits = (kind: Ornament) => taken + ORNAMENT_WIDTH[kind] <= width;
    let kind: Ornament | null = fits('dice') ? (at % 2 === 0 ? 'candle' : 'dice') : null;
    // One spider is enough for a bookcase.
    if (fits('spider') && dust >= 3 && spiders === 0) {
      kind = 'spider';
      spiders = 1;
    }
    const spare = width - (taken - GAP * row.length) - (kind ? ORNAMENT_WIDTH[kind] : 0);
    const gaps = row.length - 1 + Number(kind !== null);
    const gap = Math.min(LOOSEST, spare / Math.max(1, gaps));
    let left = 0;
    const boxes = row.map(({ item, side }, i) => {
      const seed = seedOf(item.game.slug);
      const placed = { item, seed, side, left: one(left), lean: leanOf(seed, i, row.length) };
      left += side + DEPTH + gap;
      return placed;
    });
    return {
      boxes,
      ornament: kind && { kind, left: one(width - ORNAMENT_WIDTH[kind]) },
      tallest: Math.max(...row.map((b) => b.side)) + DEPTH,
      dust,
    };
  });
}

/** A few boxes lean a little, on the neighbour that holds them up. */
function leanOf(seed: number, at: number, count: number): number {
  const lean = seed % 7;
  if (lean === 1 && at < count - 1) return 1.8;
  return lean === 4 && at > 0 ? -1.8 : 0;
}

/** The dust's specks over a box, in a 100 by 100 view: `n` dots, thicker toward the top. */
export function specks(seed: number, n: number): string {
  const r = seeded(seed);
  return Array.from({ length: n }, () => `M${one(r() * 100)} ${one(Math.pow(r(), 1.3) * 100)}h.1`).join('');
}

/** The dust on a box's top, in a 100 by 17 view. `dust` from 1 to 4 piles it higher. */
export function dustPile(seed: number, dust: number): string {
  const r = seeded(seed + 9);
  const steps = Array.from({ length: 10 }, (_, i) => i * 10);
  const top = steps.map(
    (x) => `Q${x + 5} ${one(5.5 - dust * 0.9 + r() * 2.5)} ${x + 10} ${one(5 - dust * 0.5 + r() * 2)}`,
  );
  const under = steps.map((x) => `Q${95 - x} ${one(11 + r() * dust * 1.7)} ${90 - x} ${one(10.5 + r() * 1.5)}`);
  return `M0 11${top.join('')}${under.join('')}z`;
}

/** Wood grain running across a board `width` by `height`, in `n` lines. */
export function grainAcross(seed: number, width: number, height: number, n: number): string {
  const r = seeded(seed);
  return Array.from({ length: n }, () => {
    const y = 2 + r() * (height - 4);
    const x = r() * width * 0.5 - 20;
    const long = 90 + r() * width * 0.8;
    const wave = () => one(r() * 6 - 3);
    return `M${one(x)} ${one(y)}c${one(long * 0.3)} ${wave()} ${one(long * 0.6)} ${wave()} ${one(long)} ${wave()}`;
  }).join('');
}

/** Wood grain running down a board `width` by `height`, in `n` lines. */
export function grainDown(seed: number, width: number, height: number, n: number): string {
  const r = seeded(seed);
  return Array.from({ length: n }, () => {
    const x = 2 + r() * (width - 4);
    const y = r() * height * 0.4 - 10;
    const long = height * (0.4 + r() * 0.8);
    const wave = () => one(r() * 8 - 4);
    return `M${one(x)} ${one(y)}c${wave()} ${one(long * 0.3)} ${wave()} ${one(long * 0.6)} ${wave()} ${one(long)}`;
  }).join('');
}

/** A bit of the cloud blown off a box: its start, its size, and how far and long it drifts. */
export interface Puff {
  x: number;
  y: number;
  size: number;
  dx: number;
  dy: number;
  seconds: number;
  /** A soft cloud, or a fleck. */
  cloud: boolean;
}

/** The dust blown off a box: soft clouds, then flecks that fly further. */
export function puffs(): Puff[] {
  const r = seeded(77);
  return Array.from({ length: 44 }, (_, i) => {
    const cloud = i < 18;
    return {
      cloud,
      x: one(r() * 74),
      y: one(4 + r() * 60),
      size: one(cloud ? 22 + r() * 34 : 2 + r() * 4),
      dx: one(26 + r() * (cloud ? 130 : 200)),
      dy: one(cloud ? 6 - r() * 52 : 28 - r() * 84),
      seconds: one(1.1 + r() * 1.3),
    };
  });
}

/** The motes hanging in the light, by percent across and px down. */
export function motes() {
  const r = seeded(31);
  return Array.from({ length: 16 }, () => ({
    x: one(10 + r() * 75),
    y: one(30 + r() * 480),
    size: one(1.6 + r() * 2),
    seconds: one(7 + r() * 8),
  }));
}

/** The id a box's button keeps, which closing its card hands focus back to. */
export const boxId = (slug: string): string => `shelf-box-${slug}`;
