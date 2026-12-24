// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { answerCost, spendWindows } from '../../api/_lib/spend';

// An answer's usage is the API's to report: any token counts. A window is
// taken from the clock: any moment.

const count = fc.integer({ min: 0, max: 2_000_000 });
const usage = fc.record({ input: count, cacheWrite: count, cacheRead: count, output: count });

describe('answerCost, for any usage', () => {
  it('is a whole number of micro-dollars, never negative', async () => {
    await fc.assert(
      fc.property(usage, (u) => {
        const cost = answerCost(u);
        expect(Number.isInteger(cost)).toBe(true);
        expect(cost).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('never falls when any one count rises', async () => {
    await fc.assert(
      fc.property(usage, fc.constantFrom('input', 'cacheWrite', 'cacheRead', 'output'), count, (u, field, more) => {
        expect(answerCost({ ...u, [field]: u[field] + more })).toBeGreaterThanOrEqual(answerCost(u));
      }),
    );
  });
});

describe('spendWindows, for any moment', () => {
  it('holds the moment in both its month and its day, the day inside the month', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: Date.UTC(2200, 0, 1) }), (at) => {
        const { month, day } = spendWindows(at);
        expect(month.start <= at && at < month.end).toBe(true);
        expect(day.start <= at && at < day.end).toBe(true);
        expect(month.start <= day.start && day.end <= month.end).toBe(true);
        expect(day.end - day.start).toBe(86_400_000);
      }),
    );
  });
});
