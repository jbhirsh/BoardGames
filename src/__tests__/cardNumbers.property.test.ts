// @vitest-environment node
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { figuresIn, figuresOfText, missingFigure } from '../../api/_lib/cardNumbers';

describe('the figures of a quote, for any text', () => {
  it('never throw, and every figure read is a non-negative whole number', async () => {
    await fc.assert(
      fc.property(fc.string(), (text) => {
        for (const n of figuresIn(text)) expect(Number.isInteger(n) && n >= 0).toBe(true);
        for (const n of figuresOfText(text)) expect(Number.isInteger(n) && n >= 0).toBe(true);
      }),
    );
  });
  it('read back a figure written in digits', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.nat(1_000_000), fc.string(), (before, n, after) => {
        expect(figuresIn(`${before} ${n} ${after}`).has(n)).toBe(true);
        expect(missingFigure(`${before} ${n} ${after}`, [n])).toBeNull();
      }),
    );
  });
  it('find no figure missing from a quote that states it, and name one that is nowhere in it', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: 2, max: 9999 }), { minLength: 1 }), (figures) => {
        const quote = figures.join(' ');
        expect(missingFigure(quote, figures)).toBeNull();
        const absent = Math.max(...figures) + 1;
        expect(missingFigure(quote, [absent])).toBe(absent);
      }),
    );
  });
});
