// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { MAX_PLAYERS, MIN_PLAYERS, pickFinger, pickIndex, spin } from '../utils/firstPlayer';
import { nextTeam, turnOrder } from '../utils/turns';

// firstPlayer.ts over any count and random: always someone, nobody left off a team.

const players = fc.integer({ min: MIN_PLAYERS, max: MAX_PLAYERS });
const random = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });
const randoms = fc.array(random, { minLength: 1, maxLength: 64 });
const source = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe('the picker, for any count and any random', () => {
  it('picks one of the players', async () => {
    await fc.assert(
      fc.property(players, random, (n, r) => {
        const pick = pickIndex(n, () => r);
        expect(Number.isInteger(pick) && pick >= 0 && pick < n).toBe(true);
      }),
    );
  });

  it('picks one of the fingers it was given', async () => {
    await fc.assert(
      fc.property(fc.uniqueArray(fc.string({ minLength: 1 }), { minLength: 1, maxLength: 5 }), random, (ids, r) => {
        expect(ids).toContain(pickFinger(ids, () => r));
      }),
    );
  });

  it('spins to a whole slice: the winner is a player, and the wheel ends with that slice at the top', async () => {
    await fc.assert(
      fc.property(players, randoms, (n, values) => {
        const { index, degrees } = spin(n, source(values));
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(n);
        const slice = 360 / n;
        // The middle of the winning slice is under the pointer, to within rounding.
        const under = (((360 - (degrees % 360)) % 360) / slice) % n;
        expect(Math.abs(under - (index + 0.5))).toBeLessThan(1e-6);
      }),
    );
  });
});

describe('turn order, for any number of teams', () => {
  it('gives every team a turn before any has two', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 2, max: 6 }), (teams) => {
        let team = 1;
        const seen = new Set<number>();
        for (let i = 0; i < teams; i++) {
          seen.add(team);
          expect(turnOrder(team, teams).filter((s) => s === 'now')).toHaveLength(1);
          team = nextTeam(team, teams);
        }
        expect(seen.size).toBe(teams);
        expect(team).toBe(1);
      }),
    );
  });
});
