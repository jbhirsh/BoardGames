// @vitest-environment node
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { readRounds, roundId, roundText, scoreRounds, type AzulRound } from '../utils/azulWall';

const round: fc.Arbitrary<AzulRound> = fc.record({
  tiles: fc.array(fc.option(fc.integer({ min: 0, max: 4 })), { minLength: 5, maxLength: 5 }),
  floor: fc.integer({ min: 0, max: 7 }),
  played: fc.boolean(),
});
const game = fc.array(round, { maxLength: 6 });

/** A second scorer, written another way: the filled spaces as a set, and each tile's ends walked. */
function scoreAnother(rounds: readonly AzulRound[]): number[] {
  const filled = new Set<string>();
  const has = (row: number, col: number) => filled.has(`${row},${col}`);
  let total = 0;
  return rounds.map(({ tiles, floor }) => {
    tiles.forEach((col, row) => {
      if (col === null || has(row, col)) return;
      filled.add(`${row},${col}`);
      let [left, right, top, foot] = [col, col, row, row];
      while (has(row, left - 1)) left--;
      while (has(row, right + 1)) right++;
      while (has(top - 1, col)) top--;
      while (has(foot + 1, col)) foot++;
      const [across, down] = [right - left + 1, foot - top + 1];
      if (across > 1) total += across;
      if (down > 1) total += down;
      if (across === 1 && down === 1) total += 1;
    });
    total = Math.max(0, total - [0, 1, 2, 4, 6, 8, 11, 14][floor]!);
    return total;
  });
}

it('scores any game as a second scorer does', async () => {
  await fc.assert(
    fc.property(game, (rounds) => {
      expect(scoreRounds(rounds).map((s) => s.total)).toEqual(scoreAnother(rounds));
    }),
  );
});

it('reads back any game as it was saved', async () => {
  await fc.assert(
    fc.property(game, (rounds) => {
      expect(readRounds(Object.fromEntries(rounds.map((r, i) => [roundId(i), roundText(r)])))).toEqual(rounds);
    }),
  );
});
