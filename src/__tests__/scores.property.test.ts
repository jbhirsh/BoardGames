// @vitest-environment node
// Property tests for score pad arithmetic over generated tables. Replay
// failures' seed with fc.assert.
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { places, type TieBreak } from '../utils/standings';
import { SEVEN_WONDERS } from '../data/pads';
import { padPlaces, padTies, padTotals, type PadValues } from '../utils/pad';
import { cleanInput, isBoxText, num } from '../utils/scoreInput';

const score = fc.integer({ min: -50, max: 200 });

/** Totals for 1–8 players, with tie-breaks of the same length. */
const table = fc.integer({ min: 1, max: 8 }).chain((n) =>
  fc.record({
    totals: fc.array(score, { minLength: n, maxLength: n }),
    breaks: fc.array(
      fc.array(fc.integer({ min: 0, max: 5 }), { minLength: n, maxLength: n }).map((values) => ({
        label: 'a tie-break',
        values,
      })),
      { maxLength: 2 },
    ),
  }),
);

/** How many players beat player `i` on total, then each tie-break in turn. */
function ahead(totals: readonly number[], breaks: readonly TieBreak[], i: number): number {
  const key = (p: number) => [totals[p], ...breaks.map((b) => b.values[p])];
  const mine = key(i);
  return totals.filter((_, p) => {
    const theirs = key(p);
    const k = theirs.findIndex((v, j) => v !== mine[j]);
    return k !== -1 && theirs[k] > mine[k];
  }).length;
}

describe('places (properties)', () => {
  it('puts each player one below everyone who beats them', async () => {
    await fc.assert(
      fc.property(table, ({ totals, breaks }) => {
        const result = places(totals, breaks);
        expect(result).toEqual(totals.map((_, i) => 1 + ahead(totals, breaks, i)));
        expect(result).toContain(1);
      }),
    );
  });

  it('only splits ties with a tie-break, never reorders by it', async () => {
    await fc.assert(
      fc.property(table, ({ totals, breaks }) => {
        const plain = places(totals);
        const broken = places(totals, breaks);
        totals.forEach((_, i) => {
          expect(broken[i]).toBeGreaterThanOrEqual(plain[i]);
          totals.forEach((_, j) => {
            if (totals[i] > totals[j]) expect(broken[i]).toBeLessThan(broken[j]);
          });
        });
      }),
    );
  });

  it("doesn't depend on the order players are listed in", async () => {
    await fc.assert(
      fc.property(
        table.chain(({ totals, breaks }) =>
          fc
            .shuffledSubarray(
              totals.map((_, i) => i),
              { minLength: totals.length, maxLength: totals.length },
            )
            .map((order) => ({ totals, breaks, order })),
        ),
        ({ totals, breaks, order }) => {
          const before = places(totals, breaks);
          const after = places(
            order.map((i) => totals[i]),
            breaks.map((b) => ({ ...b, values: order.map((i) => b.values[i]) })),
          );
          expect(after).toEqual(order.map((i) => before[i]));
        },
      ),
    );
  });
});

const count = fc.integer({ min: 0, max: 20 });
const { fields } = SEVEN_WONDERS;
const SYMBOLS = ['tablets', 'compasses', 'gears'];
/** A player's typed 7 Wonders column. */
const column: fc.Arbitrary<PadValues> = fc
  .record(Object.fromEntries(fields.filter((f) => f.input !== 'set').map((f) => [f.id, count])))
  .map((typed) => Object.fromEntries(Object.entries(typed).map(([id, n]) => [id, String(n)])));

describe('7 Wonders sheet (properties)', () => {
  it('totals exactly its rows', async () => {
    await fc.assert(
      fc.property(column, (values) => {
        const { points, total } = padTotals(fields, values);
        expect(total).toBe(points.reduce((sum, vp) => sum + vp, 0));
      }),
    );
  });

  it('never scores less for one more science symbol', async () => {
    await fc.assert(
      fc.property(column, fc.constantFrom(...SYMBOLS), (values, symbol) => {
        const more = { ...values, [symbol]: String(num(values[symbol]!) + 1) };
        expect(padTotals(fields, more).total).toBeGreaterThan(padTotals(fields, values).total);
      }),
    );
  });

  it('places by total, then coins, with players level on both sharing', async () => {
    await fc.assert(
      fc.property(fc.array(column, { minLength: 1, maxLength: 7 }), (columns) => {
        const scores = columns.map((values) => ({
          total: padTotals(fields, values).total,
          coins: num(values.coins!),
        }));
        const ties = padTies(
          SEVEN_WONDERS,
          fields,
          columns.map((values) => ({ values, holds: [] })),
        );
        const placed = padPlaces(
          SEVEN_WONDERS,
          scores.map((s) => s.total),
          ties,
        );
        scores.forEach((s, i) => {
          const better = scores.filter((o) => o.total > s.total || (o.total === s.total && o.coins > s.coins));
          expect(placed[i]).toBe(1 + better.length);
        });
      }),
    );
  });
});

describe('number boxes (properties)', () => {
  const max = fc.integer({ min: 1, max: 999 });

  it('store only box text, within the bounds, whatever is typed', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.boolean(), max, (typed, allowNeg, cap) => {
        const stored = cleanInput(typed, allowNeg, cap);
        expect(isBoxText(stored)).toBe(true);
        expect(num(stored)).toBeLessThanOrEqual(cap);
        expect(num(stored)).toBeGreaterThanOrEqual(allowNeg ? -cap : 0);
      }),
    );
  });

  it('leave clean text as it is', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.boolean(), max, (typed, allowNeg, cap) => {
        const stored = cleanInput(typed, allowNeg, cap);
        expect(cleanInput(stored, allowNeg, cap)).toBe(stored);
      }),
    );
  });

  it('read back any whole number they stored', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -999, max: 999 }), (n) => {
        expect(num(cleanInput(String(n), true, 999))).toBe(n);
      }),
    );
  });
});
