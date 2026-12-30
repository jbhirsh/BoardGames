// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NEVER_WEIGHT, dealWeighted, lastDays, lastPlayedLine, waitWeight } from '../utils/notLately';

const TODAY = '2026-12-27';
/** Random numbers in the order given. */
const rolls = (...n: number[]) => {
  let i = 0;
  return () => n[i++]!;
};

describe('waitWeight', () => {
  it('weighs a game by the days it has waited, and one never logged the most', () => {
    expect(waitWeight(TODAY, TODAY)).toBe(1);
    // A day still ahead counts as today.
    expect(waitWeight('2026-12-29', TODAY)).toBe(1);
    expect(waitWeight('2026-12-17', TODAY)).toBe(11);
    expect(waitWeight('2020-01-01', TODAY)).toBe(NEVER_WEIGHT - 1);
    expect(waitWeight(undefined, TODAY)).toBe(NEVER_WEIGHT);
  });
});

describe('lastDays', () => {
  it('keeps the latest day of each game and of each part, whatever order the plays come in', () => {
    const play = (gameId: string, part: string, playedOn: string) => ({ gameId, part, playedOn });
    const days = lastDays([
      play('card-deck', 'hearts', '2026-11-01'),
      play('card-deck', 'euchre', '2026-12-01'),
      play('card-deck', 'hearts', '2026-10-01'),
      play('azul', '', '2026-09-01'),
    ]);
    expect(Object.fromEntries(days)).toEqual({
      'card-deck': '2026-12-01',
      'card-deck/hearts': '2026-11-01',
      'card-deck/euchre': '2026-12-01',
      azul: '2026-09-01',
    });
  });
});

describe('dealWeighted', () => {
  const one = () => 1;

  it('deals different items, no more than asked for or than there are', () => {
    const random = vi.spyOn(Math, 'random');
    expect(new Set(dealWeighted(['a', 'b', 'c', 'd', 'e', 'f'], 5, one, Math.random)).size).toBe(5);
    expect(dealWeighted(['a', 'b'], 5, one, Math.random).sort()).toEqual(['a', 'b']);
    expect(dealWeighted([], 5, one, Math.random)).toEqual([]);
    // Two numbers an item, which the page rolls ahead of time.
    expect(random).toHaveBeenCalledTimes(14);
  });

  it('gives each item its share of the roll', () => {
    const weight = (x: string) => ({ a: 1, b: 2, c: 7 })[x]!;
    const drawn = (roll: number) => dealWeighted(['a', 'b', 'c'], 1, weight, rolls(roll, 0))[0];
    expect([0, 0.099, 0.1, 0.299, 0.3, 0.999].map(drawn)).toEqual(['a', 'a', 'b', 'b', 'c', 'c']);
  });

  it('takes the last item when rounding leaves the roll past the end', () => {
    expect(dealWeighted(['a', 'b'], 1, one, rolls(1, 0))).toEqual(['b']);
  });

  it('puts each card in a random place, and leaves the pool as it was', () => {
    const pool = ['a', 'b', 'c'];
    // Always the first left, placed: b before a, then c between them.
    expect(dealWeighted(pool, 3, one, rolls(0, 0, 0, 0, 0, 0.5))).toEqual(['b', 'c', 'a']);
    expect(dealWeighted(pool, 3, one, rolls(0, 0, 0, 0.99, 0, 0.99))).toEqual(['a', 'b', 'c']);
    expect(pool).toEqual(['a', 'b', 'c']);
  });
});

describe('lastPlayedLine', () => {
  it('says how long ago, or that no play is logged', () => {
    expect(lastPlayedLine(undefined, TODAY)).toBe('No plays logged yet');
    expect(lastPlayedLine('2026-08-27', TODAY)).toBe('Last played 4 months ago');
  });
});
