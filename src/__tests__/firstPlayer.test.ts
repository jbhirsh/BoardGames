// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  MAX_FINGERS,
  clampPlayers,
  dealCards,
  pickFinger,
  pickIndex,
  potatoBeatMs,
  potatoMs,
  offeredWays,
  waysFor,
} from '../utils/firstPlayer';
import { clampTeam, clampTeams, nextTeam, turnOrder } from '../utils/turns';

// The picker's choices (utils/firstPlayer.ts) and the timer's turn order (utils/turns.ts), with a random of our own.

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

  it.each([
    [2, 8000, 16000],
    [3, 9000, 20000],
    [4, 10000, 24000],
    [5, 10000, 28000],
    [7, 10000, 36000],
    [8, 10000, 40000],
    [20, 10000, 40000],
  ])('times a potato for %i players from %i to %i ms', (players, min, max) => {
    expect(potatoMs(() => 0, players)).toBe(min);
    expect(potatoMs(() => 0.5, players)).toBe((min + max) / 2);
    expect(potatoMs(() => 0.99999999, players)).toBe(max - 1);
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
    // A team game picks a team, never a finger.
    expect(waysFor(2, true)).toEqual(['wheel', 'potato', 'cards']);
    expect(waysFor(2, false)).toEqual(['wheel', 'potato', 'cards', 'fingers']);
  });
});

describe('teams', () => {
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

describe('the ways a screen offers', () => {
  it('leaves only Fingers out without a touch screen, and keeps the saved choice for one with', () => {
    expect(offeredWays('fingers', 4, false, false)).toEqual({ ways: ['wheel', 'potato', 'cards'], shownWay: 'wheel' });
    expect(offeredWays('cards', 4, false, false).shownWay).toBe('cards');
    expect(offeredWays('fingers', 4, false, true)).toEqual({
      ways: ['wheel', 'potato', 'cards', 'fingers'],
      shownWay: 'fingers',
    });
  });
});
