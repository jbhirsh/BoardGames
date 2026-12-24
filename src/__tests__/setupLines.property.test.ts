// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { supportedCount } from '../data/setupLines';

describe('supportedCount, for any player count', () => {
  it('gives a count the card covers or nothing, never another', async () => {
    await fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 1, max: 12 })), fc.integer(), (counts, players) => {
        const got = supportedCount({ counts, tags: {}, lines: () => [] }, players);
        expect(got).toBe(counts.includes(players) ? players : null);
      }),
    );
  });
});
