// @vitest-environment node
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS, padDelete, padDigit } from '../utils/playersPad';

const count = fc.integer({ min: 0, max: MAX_PLAYERS });

describe('the players pad', () => {
  it('always leaves a count from 0 (Any) to the most', async () => {
    await fc.assert(
      fc.property(count, fc.integer({ min: 0, max: 9 }), (n, d) => {
        const next = padDigit(n, d);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThanOrEqual(MAX_PLAYERS);
      }),
    );
  });

  it('reads back what a digit key set, and a delete after it gives Any', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 9 }), (d) => {
        expect(padDigit(0, d)).toBe(d);
        expect(padDelete(padDigit(0, d))).toBe(0);
      }),
    );
  });
});
