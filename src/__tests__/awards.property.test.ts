// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { awardKey, awardsSummary, isWin, mergeAwards, sameAwards, type OwnAward } from '../utils/awards';
import { keepAwards } from '../../api/_lib/awardSearch';

const result = fc.constantFrom('Winner', 'Nominee', 'Finalist', 'Inductee');
const award: fc.Arbitrary<OwnAward> = fc.record({
  name: fc.string({ minLength: 1, maxLength: 30 }),
  year: fc.integer({ min: 1900, max: 2026 }),
  result,
});

describe('awards helpers, for any input', () => {
  it('mergeAwards lists each award and year once, never loses one, and is the same in any order', async () => {
    await fc.assert(
      fc.property(fc.array(award, { maxLength: 12 }), fc.array(award, { maxLength: 12 }), (a, b) => {
        const merged = mergeAwards(a, b);
        const keys = merged.map((x) => awardKey(x.name, x.year));
        expect(new Set(keys).size).toBe(keys.length);
        for (const x of [...a, ...b]) expect(keys).toContain(awardKey(x.name, x.year));
        expect(sameAwards(merged, mergeAwards(b, a))).toBe(true);
        for (let i = 1; i < merged.length; i++) expect(merged[i - 1].year).toBeGreaterThanOrEqual(merged[i].year);
      }),
    );
  });

  it('a win is never replaced by a nomination of the same award', async () => {
    await fc.assert(
      fc.property(award, (a) => {
        const merged = mergeAwards([{ ...a, result: 'Winner' }], [{ ...a, result: 'Nominee' }]);
        expect(merged).toHaveLength(1);
        expect(isWin(merged[0].result)).toBe(true);
      }),
    );
  });

  it('awardsSummary counts every award once', async () => {
    await fc.assert(
      fc.property(fc.array(award, { maxLength: 30 }), (list) => {
        const says = awardsSummary(list);
        const numbers = (says.match(/\d+/g) ?? []).map(Number);
        expect(numbers.reduce((s, n) => s + n, 0)).toBe(list.length);
      }),
    );
  });
});

describe('keepAwards, for any report', () => {
  it('never throws, and keeps only awards that are clean, new and few', async () => {
    await fc.assert(
      fc.property(
        fc.anything(),
        fc.array(fc.record({ name: fc.string(), year: fc.integer(), result: fc.string() })),
        (report, known) => {
          const kept = keepAwards(report, known, 2026);
          expect(kept.length).toBeLessThanOrEqual(12);
          const keys = kept.map((k) => awardKey(k.name, k.year));
          expect(new Set(keys).size).toBe(keys.length);
          for (const k of kept) {
            expect(k.year).toBeGreaterThanOrEqual(1900);
            expect(k.year).toBeLessThanOrEqual(2026);
            expect(k.name).toBe(k.name.trim());
            expect(['Winner', 'Nominee', 'Finalist', 'Inductee']).toContain(k.result);
          }
        },
      ),
    );
  });
});

describe('mergeAwards on equal results', () => {
  it('keeps the same one whichever list comes first (a Winner and an Inductee count the same)', () => {
    const winner = { name: ' ', year: 1903, result: 'Winner' };
    const inductee = { name: ' ', year: 1903, result: 'Inductee' };
    expect(mergeAwards([winner], [inductee])).toEqual(mergeAwards([inductee], [winner]));
    expect(mergeAwards([winner], [inductee])).toEqual([inductee]);
  });
});
