// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { dealKingdom, KINGDOM_LIST, sortCards } from '../utils/kingdomCards';

const pool = fc.subarray([...KINGDOM_LIST]);
/** A random source from a list of numbers in [0, 1), repeating. */
const source = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};
const unit = fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), { minLength: 1, maxLength: 40 });

describe('dealKingdom, for any pool and any luck', () => {
  it('picks at most ten different cards, all from the pool, and ten when it can', async () => {
    await fc.assert(
      fc.property(pool, fc.boolean(), unit, (cards, even, values) => {
        const names = dealKingdom(cards, even, source(values));
        expect(names.length).toBe(Math.min(10, cards.length));
        expect(new Set(names).size).toBe(names.length);
        for (const n of names) expect(cards.some((c) => c.name === n)).toBe(true);
      }),
    );
  });

  it('with even costs, takes a card from every cost band before a second from any', async () => {
    await fc.assert(
      fc.property(pool, unit, (cards, values) => {
        const band = (n: string) => Math.min(Math.max(cards.find((c) => c.name === n)!.cost, 2), 6);
        const bands = new Set(cards.map((c) => Math.min(Math.max(c.cost, 2), 6)));
        const names = dealKingdom(cards, true, source(values));
        const firstRound = new Set(names.slice(0, bands.size).map(band));
        expect(firstRound.size).toBe(Math.min(bands.size, names.length));
      }),
    );
  });
});

describe('sortCards, for any pool and order', () => {
  it('keeps every card once, whichever way it sorts', async () => {
    await fc.assert(
      fc.property(pool, fc.constantFrom('name', 'bonus', 'set', 'cost'), (cards, sort) => {
        const sorted = sortCards(cards, sort);
        expect(sorted).toHaveLength(cards.length);
        expect(new Set(sorted.map((c) => c.name))).toEqual(new Set(cards.map((c) => c.name)));
      }),
    );
  });
});
