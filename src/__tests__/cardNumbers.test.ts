// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { figuresIn, figuresOfText, missingFigure } from '../../api/_lib/cardNumbers';

// The figures a card line is held to its quote for (api/_lib/cardNumbers.ts).

describe('figuresIn', () => {
  it('reads digits, with a thousands comma dropped', () => {
    expect([...figuresIn('Score 30 points, or 1,000 at most, over 4 rounds')].sort((a, b) => a - b)).toEqual([
      4, 30, 1000,
    ]);
  });
  it('does not join a list written with a comma and no space as one number', () => {
    expect([...figuresIn('players 3,4 and 5')].sort((a, b) => a - b)).toEqual([3, 4, 5]);
  });
  it('reads number words, in any case, from zero to twenty and the tens', () => {
    const got = figuresIn('SEVEN cards, then Twelve, nineteen, twenty, ninety and a hundred');
    for (const n of [7, 12, 19, 20, 90, 100]) expect(got.has(n)).toBe(true);
    expect(figuresIn('zero').has(0)).toBe(true);
  });
  it('reads a tens word with a ones word, hyphenated or not, as one number and each alone', () => {
    const got = figuresIn('twenty-five or thirty two or forty');
    for (const n of [25, 20, 5, 32, 30, 2, 40]) expect(got.has(n)).toBe(true);
    expect(figuresIn('thirty ten').has(40)).toBe(false);
    expect(figuresIn('thirty zero').has(30)).toBe(true);
    expect(figuresIn('thirty zero').has(0)).toBe(true);
  });
  it('reads twice, double, pair and triple, and not an ordinal or "once", which state no figure', () => {
    expect([...figuresIn('twice')]).toEqual([2]);
    expect(figuresIn('a double and a pair').has(2)).toBe(true);
    expect(figuresIn('a triple').has(3)).toBe(true);
    expect(figuresIn('the first team, the second time, once').size).toBe(0);
  });
  it('reads a thousands comma only before three digits, and a long number as one', () => {
    expect(figuresIn('12,345')).toEqual(new Set([12345]));
    expect(figuresIn('1,234,567')).toEqual(new Set([1234567]));
    expect(figuresIn('1,23')).toEqual(new Set([1, 23]));
  });
  it('reads each of double, pair and triple, and nothing from an empty text', () => {
    expect(figuresIn('a double')).toEqual(new Set([2]));
    expect(figuresIn('a pair')).toEqual(new Set([2]));
    expect(figuresIn('a triple')).toEqual(new Set([3]));
    expect(figuresIn('')).toEqual(new Set());
  });
  it('adds a ones word only to a tens word before it', () => {
    expect(figuresIn('two three')).toEqual(new Set([2, 3]));
    expect(figuresIn('thirty')).toEqual(new Set([30]));
    expect(figuresIn('thirty the five')).toEqual(new Set([30, 5]));
    expect(figuresIn('ninety-nine')).toEqual(new Set([90, 9, 99]));
    expect(figuresIn('five twenty')).toEqual(new Set([5, 20]));
  });
  it('reads a hundred, alone or after a ones word', () => {
    expect(figuresIn('a hundred')).toEqual(new Set([100]));
    expect(figuresIn('two hundred')).toEqual(new Set([2, 100, 200]));
    expect(figuresIn('hundred two')).toEqual(new Set([100, 2]));
    expect(figuresIn('we need two hundred')).toEqual(new Set([2, 100, 200]));
    expect(figuresIn('three or a hundred')).toEqual(new Set([3, 100]));
  });
  it('reads nothing from other words', () => {
    expect(figuresIn('The game ends when someone wins.').size).toBe(0);
  });
});

describe('figuresOfText', () => {
  it('lists the digits of a line in order, markup and braces included', () => {
    expect(figuresOfText('Give **3** cards, {5} tiles and 1,200 coins')).toEqual([3, 5, 1200]);
    expect(figuresOfText('No figures here')).toEqual([]);
  });
});

describe('missingFigure', () => {
  const quote = 'The game is played to 10 points with six players.';
  it('is null when the quote states every figure, by digit or by word', () => {
    expect(missingFigure(quote, [10, 6])).toBeNull();
    expect(missingFigure(quote, [])).toBeNull();
  });
  it('names the first figure the quote does not state, and skips a null', () => {
    expect(missingFigure(quote, [null, 10, 7, 8])).toBe(7);
  });
  it('lets zero and none through, in either sign', () => {
    expect(missingFigure(quote, [0, -0, null])).toBeNull();
  });
  it('reads a negative figure by its size', () => {
    expect(missingFigure(quote, [-10])).toBeNull();
    expect(missingFigure(quote, [-9])).toBe(-9);
  });
  it('lets a 1 through only when told it may be "a point"', () => {
    expect(missingFigure(quote, [1])).toBe(1);
    expect(missingFigure(quote, [1], { oneFree: true })).toBeNull();
    expect(missingFigure(quote, [-1], { oneFree: true })).toBeNull();
    expect(missingFigure(quote, [2], { oneFree: true })).toBe(2);
  });
  it('lets through the figures it is told are free, a line’s own player counts', () => {
    expect(missingFigure(quote, [3, 4], { free: [3] })).toBe(4);
    expect(missingFigure(quote, [3], { free: [3, 4] })).toBeNull();
  });
  it('does not take a figure inside a longer one', () => {
    expect(missingFigure('Play to 100 points.', [10])).toBe(10);
    expect(missingFigure('Play to 10 points.', [100])).toBe(100);
  });
});
