// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { isSpentLimit, isTransient } from '../../api/_lib/claude';

// What a Claude call throws (api/_lib/claude.ts) comes from the SDK and the
// network: anything at all.

describe('isTransient, for anything thrown', () => {
  it('never throws, and answers a boolean', async () => {
    await fc.assert(
      fc.property(fc.anything(), (err) => {
        expect(typeof isTransient(err)).toBe('boolean');
        expect(typeof isSpentLimit(err)).toBe('boolean');
      }),
    );
  });

  it('retries every 5xx but 501 and no other status, whatever else the error carries', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 100, max: 599 }), fc.anything(), fc.anything(), (status, name, type) => {
        expect(isTransient({ status, name, type })).toBe(
          (status >= 500 && status !== 501) || name === 'APIConnectionError',
        );
      }),
    );
  });
});
