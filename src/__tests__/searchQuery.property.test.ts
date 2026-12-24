import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { parseSearch } from '../utils/searchQuery';
import { MAX_PLAYERS } from '../utils/playersPad';

// The search box's reader (src/utils/searchQuery.ts) over whatever is typed or pasted.

describe('parseSearch, for any text', () => {
  it('never throws, and answers counts in range', async () => {
    await fc.assert(
      fc.property(fc.string(), (text) => {
        const p = parseSearch(text);
        expect(p.players >= 0 && p.players <= MAX_PLAYERS).toBe(true);
        expect(Number.isInteger(p.mins) && p.mins >= 0).toBe(true);
      }),
    );
  });

  it('reads back the count it was given, whatever surrounds it', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_PLAYERS }), fc.constantFrom('', ' ', '  '), (n, space) => {
        expect(parseSearch(`${space}${n} players${space}`).players).toBe(n);
        expect(parseSearch(`${n}${space ? ' ' : ''}min`).mins).toBe(n);
      }),
    );
  });
});
