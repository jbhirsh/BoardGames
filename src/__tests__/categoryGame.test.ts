// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { CATEGORY_GAMES } from './helpers/padRules';
import { categoriesWon, categoryStanding, isCategoryTable } from '../utils/categoryGame';

const row = fc.array(fc.boolean(), { minLength: 4, maxLength: 4 });
const table = fc.array(row, { minLength: 3, maxLength: 8 });

describe('Analyze Me standings', () => {
  it('has no winner until someone holds all four categories', () => {
    expect(
      categoryStanding([
        [true, true, true, false],
        [false, false, false, false],
        [true, false, true, false],
      ]),
    ).toEqual({
      winners: [],
      over: false,
    });
    expect(
      categoryStanding([
        [true, true, true, true],
        [false, false, false, false],
        [true, false, true, false],
      ]),
    ).toEqual({
      winners: [0],
      over: true,
    });
  });

  it('names every player holding all four, as a table that kept playing can have two', () => {
    expect(
      categoryStanding([
        [true, true, true, true],
        [true, true, true, true],
        [false, false, false, false],
      ]).winners,
    ).toEqual([0, 1]);
  });

  it('never throws, and is over exactly when a row is all true', async () => {
    await fc.assert(
      fc.property(table, (won) => {
        const s = categoryStanding(won);
        expect(s.over).toBe(won.some((cats) => cats.every(Boolean)));
        expect(s.winners.every((i) => won[i].every(Boolean))).toBe(true);
        expect(s.winners.length > 0).toBe(s.over);
      }),
    );
  });

  it('counts the categories won', async () => {
    expect(categoriesWon([true, false, true, false])).toBe(2);
    await fc.assert(
      fc.property(row, (cats) => {
        expect(categoriesWon(cats)).toBe(cats.filter((c) => c).length);
      }),
    );
  });
});

describe('the saved table', () => {
  it('takes what the pad writes, 3 to 8 players with a flag a category', async () => {
    await fc.assert(
      fc.property(table, (won) => {
        expect(isCategoryTable(CATEGORY_GAMES['analyze-me'], won)).toBe(true);
      }),
    );
  });

  it('refuses the wrong number of players, the wrong number of categories and anything that is not flags', () => {
    const four = [false, false, false, false];
    expect(isCategoryTable(CATEGORY_GAMES['analyze-me'], [four, four])).toBe(false);
    expect(isCategoryTable(CATEGORY_GAMES['analyze-me'], Array<boolean[]>(9).fill(four))).toBe(false);
    expect(isCategoryTable(CATEGORY_GAMES['analyze-me'], [four, four, [false, false, false]])).toBe(false);
    expect(isCategoryTable(CATEGORY_GAMES['analyze-me'], [four, four, [0, 1, 0, 1]])).toBe(false);
    expect(isCategoryTable(CATEGORY_GAMES['analyze-me'], [four, four, [false, 'x', false, false]])).toBe(false);
    expect(isCategoryTable(CATEGORY_GAMES['analyze-me'], [four, four, 'nope'])).toBe(false);
    expect(isCategoryTable(CATEGORY_GAMES['analyze-me'], null)).toBe(false);
  });
});
