// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { handPlaces } from '../utils/kingdomHand';

const xs = (count: number, open: number, wide = false) =>
  handPlaces(count, open, wide).map((p) => Number(p.x.toFixed(1)));

describe('the hand at rest', () => {
  it('holds a lone card upright in the middle', () => {
    expect(handPlaces(1, -1, false)).toEqual([{ x: 0, y: 0, turn: 0 }]);
  });
  it('keeps a few cards close, and fans ten from edge to edge', () => {
    expect(xs(3, -1)).toEqual([-44, 0, 44]);
    expect(xs(3, -1, true)).toEqual([-62, 0, 62]);
    expect(xs(10, -1)).toEqual([-128, -99.6, -71.1, -42.7, -14.2, 14.2, 42.7, 71.1, 99.6, 128]);
    expect(xs(10, -1, true).at(-1)).toBe(266);
  });
  it('turns each card 5 degrees from the next, or less once that would pass 36 in all', () => {
    expect(handPlaces(3, -1, false).map((p) => p.turn)).toEqual([-5, 0, 5]);
    expect(handPlaces(10, -1, false).map((p) => p.turn)).toEqual([-18, -14, -10, -6, -2, 2, 6, 10, 14, 18]);
  });
  it('drops toward its ends, more on a computer', () => {
    const drops = (wide: boolean) => handPlaces(10, -1, wide).map((p) => Number(p.y.toFixed(1)));
    expect(drops(false).slice(0, 5)).toEqual([13.7, 8.3, 4.3, 1.5, 0.2]);
    expect(drops(true)[0]).toBe(16.8);
  });
});

describe('the hand with one card shown whole', () => {
  it('moves only the cards over it, which share the room left', () => {
    expect(xs(3, 0)).toEqual([-44, 36, 80]);
    expect(xs(3, 2)).toEqual([-44, 0, 44]);
    expect(xs(10, 5)).toEqual([-128, -99.6, -71.1, -42.7, -14.2, 14.2, 94.2, 105.5, 116.7, 128]);
  });
  it('moves the card itself, and those under it, only when there is no room to its right', () => {
    expect(xs(10, 8)).toEqual([-128, -99.6, -71.1, -42.7, -14.2, 14.2, 42.7, 48, 48, 128]);
    // Two over it: they keep the least air between them.
    expect(xs(10, 7)).toEqual([-128, -99.6, -71.1, -42.7, -14.2, 14.2, 40, 40, 120, 128]);
    // None over it: it stays at the edge.
    expect(xs(10, 9)).toEqual(xs(10, -1));
  });
  it('stands it straight at the top', () => {
    expect(handPlaces(10, 0, false)[0]).toEqual({ x: -128, y: 0, turn: 0 });
  });

  it('is clear of the next card, in order and on the screen, for any hand', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), fc.nat(9), fc.boolean(), (count, at, wide) => {
        const open = at % count;
        const x = handPlaces(count, open, wide).map((p) => p.x);
        const [card, edge] = wide ? [88, 410] : [72, 128];
        if (open < count - 1) expect(x[open + 1]! - x[open]!).toBeGreaterThanOrEqual(card + 8 - 1e-9);
        expect([...x].sort((a, b) => a - b)).toEqual(x);
        for (const each of x) expect(Math.abs(each)).toBeLessThanOrEqual(edge + 1e-9);
      }),
    );
  });
});
