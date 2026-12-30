// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { parsePick } from '../../api/_lib/boxArtPick';

// Any pick never throws; accepted ones are in range, rounded, idempotent,
// and out-of-range refused.

describe('parsePick (properties)', () => {
  it('never throws, whatever it is given', async () => {
    await fc.assert(
      fc.property(fc.anything(), (raw) => {
        expect(() => parsePick(raw)).not.toThrow();
      }),
    );
  });

  it('keeps what it takes in range and stable under being taken again', async () => {
    const number = fc.oneof(fc.double(), fc.double({ min: -0.5, max: 1.5 }), fc.constant(-0));
    await fc.assert(
      fc.property(
        fc.record({ imageId: fc.oneof(fc.integer(), fc.double()), zoom: number, x: number, y: number }),
        (raw) => {
          const pick = parsePick(raw);
          // Every run asserts, so a test whose inputs are all refused still checks something.
          if (pick === null) {
            expect(pick).toBeNull();
            return;
          }
          expect(Number.isSafeInteger(pick.imageId) && pick.imageId > 0).toBe(true);
          for (const v of [pick.zoom, pick.x, pick.y]) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
            expect(Object.is(v, -0)).toBe(false);
          }
          expect(parsePick(pick)).toEqual(pick);
        },
      ),
    );
  });

  it('refuses any field outside 0 to 1, or a non-number', async () => {
    const bad = fc.oneof(
      fc.double({ min: 1.0001, max: 1e9 }),
      fc.double({ min: -1e9, max: -0.0001 }),
      fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
      fc.string(),
    );
    await fc.assert(
      fc.property(bad, fc.constantFrom('zoom', 'x', 'y'), (value, field) => {
        expect(parsePick({ imageId: 1, zoom: 0.5, x: 0.5, y: 0.5, [field]: value })).toBeNull();
      }),
    );
  });
});
