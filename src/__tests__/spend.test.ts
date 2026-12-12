// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { answerCost, NO_USAGE, spendBudget, spendWindows } from '../../api/_lib/spend';

describe('answerCost', () => {
  it("prices Haiku 5.5's tokens in micro-dollars, cache writes at 1.25 times and reads at a tenth", () => {
    expect(answerCost(NO_USAGE)).toBe(0);
    expect(answerCost({ input: 10_000, cacheWrite: 0, cacheRead: 0, output: 200 })).toBe(1100);
    expect(answerCost({ input: 0, cacheWrite: 10_000, cacheRead: 0, output: 0 })).toBe(1250);
    expect(answerCost({ input: 0, cacheWrite: 0, cacheRead: 10_000, output: 0 })).toBe(100);
  });

  it('prices a prompt over 100K tokens at the longer rate, five times over', () => {
    expect(answerCost({ input: 100_000, cacheWrite: 0, cacheRead: 0, output: 0 })).toBe(10_000);
    expect(answerCost({ input: 100_001, cacheWrite: 0, cacheRead: 0, output: 100 })).toBe(Math.ceil(50_000.5 + 250));
    // The cached part counts toward the prompt's length.
    expect(answerCost({ input: 1, cacheWrite: 0, cacheRead: 100_000, output: 0 })).toBe(Math.ceil(0.5 + 5000));
  });

  it('rounds a fraction of a micro-dollar up, so spend is never under-counted', () => {
    expect(answerCost({ input: 1, cacheWrite: 0, cacheRead: 0, output: 0 })).toBe(1);
  });
});

describe('spendBudget', () => {
  it("gives production $15 a month and previews $1, each with a day's ceiling of a quarter", () => {
    expect(spendBudget('production')).toEqual({ month: 15_000_000, day: 3_750_000 });
    expect(spendBudget('preview')).toEqual({ month: 1_000_000, day: 250_000 });
    expect(spendBudget(undefined)).toEqual({ month: 1_000_000, day: 250_000 });
  });
});

describe('spendWindows', () => {
  it('is the UTC month and day the moment falls in', () => {
    expect(spendWindows(Date.UTC(2026, 10, 30, 23, 59))).toEqual({
      month: { start: Date.UTC(2026, 10, 1), end: Date.UTC(2026, 11, 1) },
      day: { start: Date.UTC(2026, 10, 30), end: Date.UTC(2026, 11, 1) },
    });
    // December's month ends with the year.
    expect(spendWindows(Date.UTC(2026, 11, 31, 1)).month).toEqual({
      start: Date.UTC(2026, 11, 1),
      end: Date.UTC(2027, 0, 1),
    });
  });
});
