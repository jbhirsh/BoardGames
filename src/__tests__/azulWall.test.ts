// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  EMPTY_ROUND,
  fullLines,
  readRounds,
  roundText,
  scoreRounds,
  WALL,
  type AzulRound,
  type ScoredRound,
} from '../utils/azulWall';

// Azul's rulebook: scoring a tile and the floor line (p. 5), the end of the game (p. 6).

const _ = null;
/** A round from each row's column, top down, then the floor spaces filled. */
const round = (tiles: (number | null)[], floor = 0): AzulRound => ({ tiles, floor, played: true });
const last = (...rounds: AzulRound[]): ScoredRound => scoreRounds(rounds).at(-1)!;
const drawn = (wall: ScoredRound['after']) => wall.map((row) => row.map((on) => (on ? 'x' : '.')).join(''));

describe('the wall', () => {
  it('starts each row one color later than the row above', () => {
    expect(WALL.map((row) => row.join(' '))).toEqual([
      'blue yellow red black white',
      'white blue yellow red black',
      'black white blue yellow red',
      'red black white blue yellow',
      'yellow red black white blue',
    ]);
  });
});

describe('a round', () => {
  it('scores 1 for a tile alone, or one touching only at a corner', () => {
    expect(last(round([2, _, _, _, _])).points).toBe(1);
    expect(last(round([0, 1, _, _, _])).rows.map((r) => r?.points)).toEqual([1, 1, undefined, undefined, undefined]);
  });

  it('scores the whole line a tile joins, across and down', () => {
    expect(last(round([0, _, _, _, _]), round([1, _, _, _, _]), round([2, _, _, _, _])).rows[0]).toEqual({
      across: 3,
      down: 0,
      points: 3,
    });
    // The rulebook's: 4 across and 3 down is 7.
    const before = [
      round([_, _, 0, _, _]),
      round([_, _, 1, _, _]),
      round([_, _, 3, _, _]),
      round([2, 2, _, _, _]),
      round([_, _, _, _, 2]),
    ];
    expect(last(...before, round([_, _, 2, _, _])).rows[2]).toEqual({ across: 4, down: 3, points: 7 });
  });

  it('places its tiles from the top down, each counting those above it', () => {
    const { rows, points } = last(round([1, 1, 1, _, _]));
    expect(rows.map((r) => r?.points)).toEqual([1, 2, 3, undefined, undefined]);
    expect(points).toBe(6);
  });

  it('is not joined across a gap', () => {
    expect(last(round([0, _, _, _, _]), round([2, _, _, _, _])).points).toBe(1);
  });

  it.each([
    [1, 1],
    [2, 2],
    [3, 4],
    [4, 6],
    [5, 8],
    [6, 11],
    [7, 14],
  ])('loses, for %i floor spaces, %i', (spaces, cost) => {
    expect(last(round([_, _, _, _, _], spaces)).floor).toBe(cost);
  });

  it('never takes the score below 0', () => {
    const [first, second] = scoreRounds([round([0, _, _, _, _], 5), round([_, 3, _, _, _])]);
    expect(first).toMatchObject({ floor: 8, points: 0, stopped: true, total: 0 });
    expect(second).toMatchObject({ points: 1, stopped: false, total: 1 });
    expect(last(round([0, 0, _, _, _]), round([_, _, _, _, _], 5))).toMatchObject({ points: -3, total: 0 });
    expect(last(round([0, _, _, _, _], 1))).toMatchObject({ points: 0, stopped: false });
  });

  it('skips a space an earlier round fills, and counts it again once that is undone', () => {
    const later = round([1, _, _, _, _]);
    expect(last(round([1, _, _, _, _]), later)).toMatchObject({ rows: [_, _, _, _, _], points: 0, total: 1 });
    expect(last(round([_, _, _, _, _]), later)).toMatchObject({ points: 1, total: 1 });
  });

  it('keeps the wall before it, and after', () => {
    const { before, after } = last(round([0, _, _, _, _]), round([_, 4, _, _, _]));
    expect(drawn(before)).toEqual(['x....', '.....', '.....', '.....', '.....']);
    expect(drawn(after)).toEqual(['x....', '....x', '.....', '.....', '.....']);
  });
});

it('counts the full rows, columns and colors', () => {
  const wall = (...rows: string[]) => rows.map((row) => [...row].map((c) => c === 'x'));
  expect(fullLines(wall('xxxxx', '.x...', '..x..', '...x.', '....x'))).toEqual({ rows: 1, columns: 0, colors: 1 });
  expect(fullLines(wall('xx..x', 'xx...', 'xx...', 'xx...', 'xxxx.'))).toEqual({ rows: 0, columns: 2, colors: 0 });
  // White starts at the end of the first row, then goes round to the start.
  expect(fullLines(wall('....x', 'x....', '.x...', '..x..', '...x.'))).toEqual({ rows: 0, columns: 0, colors: 1 });
});

describe('a saved round', () => {
  it('is its tiles, its floor spaces and whether it was played', () => {
    expect(roundText({ tiles: [3, 0, _, 1, 4], floor: 7, played: true })).toBe('3,0,-,1,4|7!');
    expect(roundText(EMPTY_ROUND)).toBe('-,-,-,-,-|0');
  });

  it('reads back as it was', () => {
    const rounds = [round([3, 0, _, 1, 4], 7), { ...EMPTY_ROUND, floor: 2 }];
    expect(readRounds({ round1: roundText(rounds[0]!), round2: roundText(rounds[1]!) })).toEqual(rounds);
  });

  it.each([
    ['5,-,-,-,-|0!'],
    ['1,-,-,-|0!'],
    ['1,-,-,-,-,-|0!'],
    ['1,-,-,-,-|8!'],
    ['1,-,-,-,-|0!!'],
    ['x1,-,-,-,-|0'],
    [''],
  ])('stops the game where it can’t be read: %s', (bad) => {
    const good = '1,-,-,-,-|0!';
    expect(readRounds({ round1: good, round2: bad, round3: good })).toHaveLength(1);
  });

  it('is none of what today’s end-only pad saved', () => {
    expect(readRounds({ track: '30', rows: '1', columns: '2', colors: '0' })).toEqual([]);
  });
});
