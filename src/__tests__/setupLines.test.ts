// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { countMatters, supportedCount, withPickFirst } from '../data/setupLines';
import type { SetupCard } from '../data/setupTypes';

const card = (counts: number[], text: (n: number) => string): SetupCard => ({
  counts,
  tags: {},
  lines: (n) => [{ id: 'deal', text: [text(n)] }],
});

describe('countMatters', () => {
  it('is false for steps that are the same at every count, true where a count changes one', () => {
    expect(countMatters(card([2, 3], () => 'Deal.'))).toBe(false);
    expect(countMatters(card([2, 3], (n) => `Deal ${n}.`))).toBe(true);
  });
});

describe('supportedCount', () => {
  it('takes a count the card covers and nothing else', () => {
    const c = card([3, 4], () => 'Deal.');
    expect(supportedCount(c, 4)).toBe(4);
    expect(supportedCount(c, 2)).toBeNull();
    expect(supportedCount(c, 0)).toBeNull();
  });
});

describe('withPickFirst', () => {
  it('ends the card with the picker from two players on', () => {
    const c = withPickFirst(card([1, 2], () => 'Deal.'));
    expect(c.lines(2).map((l) => l.id)).toEqual(['deal', 'pick-first']);
    expect(c.lines(1).map((l) => l.id)).toEqual(['deal']);
  });
});
