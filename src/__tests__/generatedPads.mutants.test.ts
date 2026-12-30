// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { CalculatorJson, SheetCategoryJson } from '../data/gameCards';
import { boardStanding, boardTarget } from '../utils/generatedPads';
import { specFromSheet } from '../data/sheetPads';
import { fieldPoints, padTotals } from '../utils/pad';

// A stored sheet card's sums, as the one pad works them out.
type SheetCard = Extract<CalculatorJson, { type: 'sheet' }>;
const spec = (card: SheetCard) => specFromSheet(card, 'card');
const categoryPoints = (category: SheetCard['categories'][number], typed: string | undefined) =>
  fieldPoints(
    spec({ type: 'sheet', direction: 'high', categories: [category] }).fields[0],
    typed === undefined ? {} : { [category.id]: typed },
  );
const sheetTotals = (card: SheetCard, values: Record<string, string>, holds: readonly string[] = []) =>
  padTotals(spec(card).fields, values, holds);

// generatedPads.ts: scoreboard targets and standing, sheet points and held categories.

type Board = Extract<CalculatorJson, { type: 'scoreboard' }>;
type Sheet = Extract<CalculatorJson, { type: 'sheet' }>;
const SRC = { sources: [{ book: 1, page: 1, quote: 'q' }] };
const board = (over: Partial<Board> = {}): Board => ({
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 10,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  ...SRC,
  ...over,
});
const cat = (id: string, over: Partial<SheetCategoryJson> = {}): SheetCategoryJson => ({
  id,
  label: id,
  rate: null,
  held: null,
  ...SRC,
  ...over,
});
const sheet = (categories: SheetCategoryJson[]): Sheet => ({ type: 'sheet', direction: 'high', categories });

describe('boardTarget', () => {
  const byCount = [
    { players: 2, target: 6 },
    { players: 3, target: 5 },
    { players: 4, target: 0 },
  ];
  it('is the card’s target for that many players', () => {
    expect(boardTarget(board({ targetByCount: byCount, target: 99 }), 2)).toBe(6);
    expect(boardTarget(board({ targetByCount: byCount, target: 99 }), 3)).toBe(5);
  });
  it('is the one target for a count the card does not list', () => {
    expect(boardTarget(board({ targetByCount: byCount, target: 99 }), 5)).toBe(99);
    expect(boardTarget(board({ targetByCount: [], target: 7 }), 2)).toBe(7);
  });
  it('is the one target when the card has none by count', () => {
    expect(boardTarget(board({ targetByCount: null, target: 7 }), 2)).toBe(7);
  });
  it('is none when there is neither', () => {
    expect(boardTarget(board({ targetByCount: byCount, target: null }), 5)).toBeNull();
    expect(boardTarget(board({ targetByCount: null, target: null }), 2)).toBeNull();
  });
  it('is a listed target of zero, not the one target', () => {
    expect(boardTarget(board({ targetByCount: byCount, target: 99 }), 4)).toBe(0);
  });
});

describe('boardStanding', () => {
  it('adds each player’s rounds to the start, a round with no entry for a player as nothing', () => {
    const s = boardStanding(board({ start: 5, target: null }), [[1, 2, 3], [4], [10, 20, 30]], 3);
    expect(s.totals).toEqual([20, 27, 38]);
  });
  it('has a total for each player there are, whatever the rounds hold', () => {
    expect(boardStanding(board(), [[1, 2, 3]], 2).totals).toEqual([1, 2]);
    expect(boardStanding(board(), [], 4).totals).toEqual([0, 0, 0, 0]);
  });
  it('leads with the highest total, all of them level before a round', () => {
    expect(boardStanding(board(), [], 3).leaders).toEqual([0, 1, 2]);
    expect(boardStanding(board(), [[3, 7, 7]], 3).leaders).toEqual([1, 2]);
    expect(boardStanding(board(), [[-3, -7, -1]], 3).leaders).toEqual([2]);
  });
  it('leads with the lowest total where the direction is low', () => {
    expect(boardStanding(board({ direction: 'low' }), [[3, 1, 1]], 3).leaders).toEqual([1, 2]);
    expect(boardStanding(board({ direction: 'low' }), [[3, 4, 5]], 3).leaders).toEqual([0]);
  });

  describe('a target to reach', () => {
    it('ends when a total reaches it, exactly or past', () => {
      expect(boardStanding(board(), [[9, 0]], 2).over).toBe(false);
      expect(boardStanding(board(), [[10, 0]], 2).over).toBe(true);
      expect(boardStanding(board(), [[0, 11]], 2).over).toBe(true);
    });
    it('is never over before a round is in, though the start is at the target', () => {
      expect(boardStanding(board({ start: 10 }), [], 2).over).toBe(false);
      expect(boardStanding(board({ start: 10, target: 0 }), [], 2).over).toBe(false);
    });
    it('counts down to it where the start is above it', () => {
      const down = board({ start: 20, target: 0 });
      expect(boardStanding(down, [[5, 5]], 2).over).toBe(false);
      expect(boardStanding(down, [[-19, 0]], 2).over).toBe(false);
      expect(boardStanding(down, [[-20, 0]], 2).over).toBe(true);
      expect(boardStanding(down, [[-25, 0]], 2).over).toBe(true);
    });
    it('counts up where the start is at the target', () => {
      const level = board({ start: 10, target: 10 });
      expect(boardStanding(level, [[1, 0]], 2).over).toBe(true);
      expect(boardStanding(level, [[-1, -1]], 2).over).toBe(false);
    });
    it('counts up where the start is below it', () => {
      expect(boardStanding(board({ start: -5, target: 0 }), [[4, 0]], 2).over).toBe(false);
      expect(boardStanding(board({ start: -5, target: 0 }), [[5, 0]], 2).over).toBe(true);
    });
    it('uses the target for these players where the card has one for the count', () => {
      const b = board({ target: null, targetByCount: [{ players: 3, target: 4 }] });
      expect(boardStanding(b, [[3, 0, 0]], 3).over).toBe(false);
      expect(boardStanding(b, [[4, 0, 0]], 3).over).toBe(true);
      expect(boardStanding(b, [[40, 0]], 2).over).toBe(false);
      const c = board({ target: 100, targetByCount: [{ players: 3, target: 4 }] });
      expect(boardStanding(c, [[4, 0, 0]], 3).over).toBe(true);
      expect(boardStanding(c, [[4, 0]], 2).over).toBe(false);
      expect(boardStanding(c, [[100, 0]], 2).over).toBe(true);
    });
  });

  describe('a set number of rounds', () => {
    it('ends after them, whatever the totals', () => {
      const r = board({ rounds: 2, target: 5 });
      expect(boardStanding(r, [[9, 0]], 2).over).toBe(false);
      expect(
        boardStanding(
          r,
          [
            [0, 0],
            [0, 0],
          ],
          2,
        ).over,
      ).toBe(true);
      expect(
        boardStanding(
          r,
          [
            [0, 0],
            [0, 0],
            [0, 0],
          ],
          2,
        ).over,
      ).toBe(true);
    });
    it('does not end before a round is in', () => {
      expect(boardStanding(board({ rounds: 0, target: null }), [], 2).over).toBe(false);
    });
  });

  it('never ends with neither a target nor rounds', () => {
    expect(boardStanding(board({ target: null }), [[100, 100]], 2).over).toBe(false);
  });
});

describe('categoryPoints', () => {
  it('is what was typed for a box with no rate, and 0 for nothing', () => {
    expect(categoryPoints(cat('a'), '7')).toBe(7);
    expect(categoryPoints(cat('a'), undefined)).toBe(0);
    expect(categoryPoints(cat('a'), '')).toBe(0);
    expect(categoryPoints(cat('a'), '-4')).toBe(-4);
  });
  it('is the count turned into points for a rate, rounded down', () => {
    const c = cat('a', { rate: { count: 3, points: 2 } });
    expect(categoryPoints(c, '2')).toBe(0);
    expect(categoryPoints(c, '3')).toBe(2);
    expect(categoryPoints(c, '8')).toBe(4);
    expect(categoryPoints(c, '9')).toBe(6);
    expect(categoryPoints(c, undefined)).toBe(0);
    expect(categoryPoints(c, '')).toBe(0);
  });
  it('is never below zero for a rate', () => {
    expect(categoryPoints(cat('a', { rate: { count: 3, points: 2 } }), '-9')).toBe(0);
    expect(categoryPoints(cat('a', { rate: { count: 1, points: 1 } }), '-1')).toBe(0);
  });
  it('can be a negative rate', () => {
    expect(categoryPoints(cat('a', { rate: { count: 2, points: -3 } }), '5')).toBe(-6);
  });
});

describe('sheetTotals', () => {
  const s = sheet([
    cat('towns'),
    cat('road', { held: 2 }),
    cat('food', { rate: { count: 2, points: 1 } }),
    cat('army', { held: 3 }),
  ]);
  it('is each category’s points in the card’s order, and their total', () => {
    expect(sheetTotals(s, { towns: '4', food: '5' })).toEqual({ points: [4, 0, 2, 0], total: 6 });
  });
  it('gives a held category’s points to the holder, only for the ones held', () => {
    expect(sheetTotals(s, { towns: '4' }, ['road'])).toEqual({ points: [4, 2, 0, 0], total: 6 });
    expect(sheetTotals(s, {}, ['army'])).toEqual({ points: [0, 0, 0, 3], total: 3 });
    expect(sheetTotals(s, {}, ['road', 'army'])).toEqual({ points: [0, 2, 0, 3], total: 5 });
  });
  it('ignores what was typed in a held category', () => {
    expect(sheetTotals(s, { road: '50', army: '50' }, [])).toEqual({ points: [0, 0, 0, 0], total: 0 });
    expect(sheetTotals(s, { road: '50' }, ['road'])).toEqual({ points: [0, 2, 0, 0], total: 2 });
  });
  it('ignores a hold on a category that is not held', () => {
    expect(sheetTotals(s, { towns: '1' }, ['towns', 'food', 'nope'])).toEqual({ points: [1, 0, 0, 0], total: 1 });
  });
  it('is nothing for a card with no categories', () => {
    expect(sheetTotals(sheet([]), {})).toEqual({ points: [], total: 0 });
  });
});
