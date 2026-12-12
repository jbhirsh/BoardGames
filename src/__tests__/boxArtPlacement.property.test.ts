// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { moved, placement, zoomed } from '../utils/boxArtPlacement';
import { placement as serverPlacement } from '../../api/_lib/coverArt';

// Whatever size the cover and wherever the owner drags or zooms, the cover
// stays framed (its edges never leave a gap inside the square on an axis
// where it is larger), zoom and position stay in range, and the picker's
// and the server's copies of the rule agree.

const dim = fc.integer({ min: 40, max: 4000 });
const unit = fc.double({ min: 0, max: 1, noNaN: true });
const place = fc.record({ zoom: unit, x: unit, y: unit });

describe('boxArtPlacement (properties)', () => {
  it('never leaves a gap on an axis the cover overflows, and centres one it does not', () => {
    fc.assert(
      fc.property(dim, dim, place, (w, h, p) => {
        const at = placement(w, h, p, 1);
        for (const [size, start] of [
          [at.width, at.left],
          [at.height, at.top],
        ] as const) {
          if (size > 1) {
            expect(start).toBeLessThanOrEqual(1e-9);
            expect(start + size).toBeGreaterThanOrEqual(1 - 1e-9);
          } else expect(start).toBeCloseTo((1 - size) / 2, 9);
        }
      }),
    );
  });

  it('agrees with the server rule', () => {
    fc.assert(
      fc.property(dim, dim, place, (w, h, p) => {
        const a = placement(w, h, p, 400);
        const b = serverPlacement(w, h, p, 400);
        expect(Math.abs(a.width - b.width) + Math.abs(a.height - b.height)).toBeLessThan(1e-6);
        expect(Math.abs(a.left - b.left) + Math.abs(a.top - b.top)).toBeLessThan(1e-6);
      }),
    );
  });

  it('keeps zoom, x and y in range through any zoom or drag', () => {
    fc.assert(
      fc.property(
        dim,
        dim,
        place,
        fc.double({ min: -3, max: 3, noNaN: true }),
        fc.double({ min: -3, max: 3, noNaN: true }),
        (w, h, p, a, b) => {
          for (const q of [zoomed(w, h, p, a), moved(w, h, p, a, b)])
            for (const v of [q.zoom, q.x, q.y]) {
              expect(v).toBeGreaterThanOrEqual(0);
              expect(v).toBeLessThanOrEqual(1);
            }
        },
      ),
    );
  });
});
