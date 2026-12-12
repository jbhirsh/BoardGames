// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { placement as clientPlacement, zoomed, moved, canMove, maxZoom, nearSquare } from '../utils/boxArtPlacement';
import { placement as serverPlacement } from '../../api/_lib/coverArt';

// The picker's preview and the server's cut frame a cover by one rule,
// written on both sides (src/utils/boxArtPlacement.ts, api/_lib/coverArt.ts):
// these tests state it and hold the two copies to one answer.

const TALL = [600, 900] as const;
const WIDE = [900, 600] as const;
const SQUARE = [800, 800] as const;
const NEAR = [800, 820] as const;

describe('placement', () => {
  it('shows the whole cover, centred, at zoom 0 (a border beside its short side)', () => {
    const p = clientPlacement(...TALL, { zoom: 0, x: 0.3, y: 0.7 }, 400);
    expect(p.height).toBeCloseTo(400);
    expect(p.width).toBeCloseTo(400 * (600 / 900));
    expect(p.left).toBeCloseTo((400 - p.width) / 2);
    expect(p.top).toBeCloseTo(0);
  });

  it('fills the square at zoom 0.5, sliding along the long side by y only', () => {
    const top = clientPlacement(...TALL, { zoom: 0.5, x: 0.9, y: 0 }, 400);
    const bottom = clientPlacement(...TALL, { zoom: 0.5, x: 0.9, y: 1 }, 400);
    expect(top).toMatchObject({ width: 400, left: 0 });
    expect(top.top).toBeCloseTo(0);
    expect(top.height).toBeCloseTo(600);
    expect(bottom.top).toBeCloseTo(-200);
    const wide = clientPlacement(...WIDE, { zoom: 0.5, x: 1, y: 0.2 }, 400);
    expect(wide.left).toBeCloseTo(-200);
    expect(wide.top).toBe(0);
  });

  it('is twice fill at zoom 1, movable along both axes', () => {
    const p = clientPlacement(...WIDE, { zoom: 1, x: 0.5, y: 0.5 }, 400);
    expect(p.height).toBeCloseTo(800);
    expect(p.width).toBeCloseTo(1200);
    expect(p.left).toBeCloseTo(-400);
    expect(p.top).toBeCloseTo(-200);
  });

  it('never zooms a nearly square cover past fill', () => {
    expect(nearSquare(...NEAR)).toBe(true);
    expect(maxZoom(...NEAR)).toBe(0.5);
    expect(maxZoom(...TALL)).toBe(1);
    expect(clientPlacement(...NEAR, { zoom: 1, x: 0, y: 0 }, 400).width).toBeCloseTo(
      clientPlacement(...NEAR, { zoom: 0.5, x: 0, y: 0 }, 400).width,
    );
  });

  it.each([TALL, WIDE, SQUARE, NEAR])('is the same in the client and the server for %j', (w, h) => {
    for (const zoom of [0, 0.25, 0.5, 0.75, 1])
      for (const x of [0, 0.4, 1])
        for (const y of [0, 0.6, 1]) {
          const place = { zoom, x, y };
          const a = clientPlacement(w, h, place, 400);
          const b = serverPlacement(w, h, place, 400);
          expect([a.width, a.height, a.left, a.top]).toEqual(
            [b.width, b.height, b.left, b.top].map((v) => expect.closeTo(v, 6)),
          );
        }
  });
});

describe('zoomed and moved', () => {
  it('clamps zoom to what the cover allows and keeps the frame centre where it was', () => {
    const start = { zoom: 0.5, x: 0.5, y: 0.5 };
    expect(zoomed(...TALL, start, 5).zoom).toBe(1);
    expect(zoomed(...TALL, start, -5).zoom).toBe(0);
    expect(zoomed(...NEAR, start, 0.3)).toBe(start);
    const before = clientPlacement(...TALL, { zoom: 0.5, x: 0.5, y: 0.2 }, 1);
    const next = zoomed(...TALL, { zoom: 0.5, x: 0.5, y: 0.2 }, 0.3);
    const after = clientPlacement(...TALL, next, 1);
    const centre = (p: typeof before) => (0.5 - p.top) / p.height;
    expect(centre(after)).toBeCloseTo(centre(before), 6);
  });

  it('moves the cover with the pointer, only along axes it overflows, within bounds', () => {
    const place = { zoom: 0.5, x: 0.5, y: 0.5 };
    const dragged = moved(...TALL, place, 0.3, 0.1);
    // Fills the width, so x doesn't move; dragging down shows more of the top.
    expect(dragged.x).toBe(0.5);
    expect(dragged.y).toBeLessThan(0.5);
    expect(moved(...TALL, place, 0, -10).y).toBe(1);
    expect(moved(...TALL, place, 0, 10).y).toBe(0);
    expect(canMove(...TALL, place)).toBe(true);
    // A wide cover fills the height and overflows only along the width.
    expect(canMove(...WIDE, place)).toBe(true);
    expect(canMove(...SQUARE, place)).toBe(false);
    expect(canMove(...TALL, { ...place, zoom: 0 })).toBe(false);
  });
});
