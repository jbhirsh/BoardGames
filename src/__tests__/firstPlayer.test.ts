// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  MAX_FINGERS,
  clampPlayers,
  fingerTeams,
  dealCards,
  pickFinger,
  pickIndex,
  potatoBeatMs,
  potatoMs,
  spin,
  spinEase,
  spinMs,
  splitTeams,
  waysFor,
} from '../utils/firstPlayer';
import { clampTeam, clampTeams, nextTeam, turnOrder } from '../utils/turns';

// The picker's choices (utils/firstPlayer.ts) and the timer's turn order (utils/turns.ts), with a random of our own.

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe('picking who goes first', () => {
  it('maps a random number onto a player, the last one included', () => {
    expect(pickIndex(8, () => 0)).toBe(0);
    expect(pickIndex(8, () => 0.5)).toBe(4);
    expect(pickIndex(8, () => 0.999999)).toBe(7);
  });

  it('keeps a pick in range even when random returns 1', () => {
    expect(pickIndex(8, () => 1)).toBe(7);
  });

  it('picks a finger by its id', () => {
    expect(pickFinger(['a', 'b', 'c'], () => 0.5)).toBe('b');
  });

  it('deals one winning card among the players', () => {
    expect(dealCards(6, () => 0.99)).toBe(5);
  });

  it('keeps a potato between its shortest and longest time', () => {
    expect(potatoMs(() => 0)).toBe(10000);
    expect(potatoMs(() => 0.9999)).toBeLessThan(40000);
  });

  it('quickens the potato’s beat over its first 8 seconds, then holds it', () => {
    expect(potatoBeatMs(0)).toBe(440);
    expect(potatoBeatMs(4000)).toBe(295);
    expect(potatoBeatMs(8000)).toBe(150);
    expect(potatoBeatMs(30000)).toBe(150);
    expect(potatoBeatMs(-5)).toBe(440);
  });

  it('keeps the player count to 2 to 20', () => {
    expect(clampPlayers(1)).toBe(2);
    expect(clampPlayers(99)).toBe(20);
  });
});

describe('the ways to pick', () => {
  it('offers Fingers only for 5 players or fewer, the others for any number', () => {
    expect(waysFor(MAX_FINGERS)).toEqual(['wheel', 'potato', 'cards', 'fingers']);
    expect(waysFor(MAX_FINGERS + 1)).toEqual(['wheel', 'potato', 'cards']);
    expect(waysFor(20)).toEqual(['wheel', 'potato', 'cards']);
  });
});

describe('the wheel', () => {
  it('stops with the middle of the winning slice under the pointer at the top', () => {
    const { index, degrees } = spin(4, seq(0.3, 0));
    expect(index).toBe(1);
    // Four slices of 90 degrees: slice 1's middle is 135 degrees clockwise of the top, so the wheel turns the rest of the way round.
    expect(degrees % 360).toBe(360 - 135);
    expect(degrees).toBeGreaterThanOrEqual(4 * 360);
  });
});

describe('more exact picks', () => {
  it('times a potato between its limits by the random number', () => {
    expect(potatoMs(() => 0.5)).toBe(25000);
    expect(potatoMs(() => 0.5, 1000, 3000)).toBe(2000);
    expect(potatoMs(() => 0.9999, 1000, 3000)).toBe(2999);
  });

  it('turns the wheel 4 to 7 whole turns more than the slice it stops on', () => {
    // Four slices: slice 1's middle needs 225 degrees past a whole number of turns.
    expect(spin(4, seq(0.3, 0)).degrees).toBe(4 * 360 + 225);
    expect(spin(4, seq(0.3, 0.3)).degrees).toBe(5 * 360 + 225);
    expect(spin(4, seq(0.3, 0.99)).degrees).toBe(7 * 360 + 225);
  });

  it('deals fingers into teams the way players are dealt', () => {
    const teams = fingerTeams(5, 2, seq(0.3, 0.6, 0.1, 0.9));
    expect(teams).toEqual(splitTeams(5, 2, seq(0.3, 0.6, 0.1, 0.9)));
    expect(teams.filter((t) => t === 0)).toHaveLength(3);
    expect(teams.filter((t) => t === 1)).toHaveLength(2);
  });

  it('shuffles with one draw for each player but the first', () => {
    let draws = 0;
    splitTeams(6, 3, () => {
      draws++;
      return 0.5;
    });
    expect(draws).toBe(5);
  });
});

describe('teams', () => {
  it('deals the players round the teams, sizes differing by at most one', () => {
    const teams = splitTeams(7, 3, () => 0.4);
    const sizes = [0, 1, 2].map((t) => teams.filter((x) => x === t).length);
    expect(sizes.sort()).toEqual([2, 2, 3]);
    expect(teams).toHaveLength(7);
  });

  it('reads its team count and the turn order from the turns module', () => {
    expect(nextTeam(1, 3)).toBe(2);
    expect(nextTeam(3, 3)).toBe(1);
    expect(turnOrder(2, 3)).toEqual(['played', 'now', 'next']);
    expect(clampTeams(1)).toBe(2);
    expect(clampTeams(9)).toBe(6);
    expect(clampTeam(5, 3)).toBe(3);
    expect(clampTeam(0, 3)).toBe(1);
  });
});

describe('spinMs and spinEase', () => {
  it('lasts 3.5 to 7 seconds, from the random', () => {
    expect(spinMs(() => 0)).toBe(3500);
    expect(spinMs(() => 0.5)).toBe(5250);
    expect(spinMs(() => 0.9999)).toBe(6999);
  });
  it('runs from 0 to 1 and slows to a stop', () => {
    expect(spinEase(0)).toBe(0);
    expect(spinEase(1)).toBe(1);
    expect(spinEase(0.5)).toBeCloseTo(31 / 32);
    // The last tenth of the time covers far less of the turn than the first tenth.
    expect(spinEase(1) - spinEase(0.9)).toBeLessThan(0.0001 + 1e-5);
    expect(spinEase(0.1)).toBeGreaterThan(0.4);
  });
});
