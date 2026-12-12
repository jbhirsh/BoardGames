/**
 * The first-player picker's choices, pure (#422): who goes first, and how the
 * players split into teams. Every function takes `random`, a number in [0, 1)
 * as Math.random gives, so a test can pass its own and the page its own; none
 * reads a clock or a global.
 */

/** A source of numbers in [0, 1). */
export type Random = () => number;

/** The ways to pick, in the order the way menu lists them. */
export const WAYS = ['wheel', 'potato', 'cards', 'fingers'] as const;
export type Way = (typeof WAYS)[number];

/** How many players the picker takes, and how many fingers a phone can be trusted to track (an iPhone follows about five touches). */
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 20;
export const MAX_FINGERS = 5;

export const clampPlayers = (n: number): number => Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(n)));

/** The ways offered for this many players: Fingers only when a phone can hold them all. */
export const waysFor = (players: number): readonly Way[] =>
  players <= MAX_FINGERS ? WAYS : WAYS.filter((w) => w !== 'fingers');

/** A whole number from 0 up to, not including, `n`. */
const below = (n: number, random: Random): number => Math.min(n - 1, Math.floor(random() * n));

/** Who goes first, as an index 0 to count - 1. */
export const pickIndex = (count: number, random: Random): number => below(count, random);

/**
 * The players dealt into `teams` teams, as each player's team (0 to
 * teams - 1): team sizes differ by at most one, nobody is left out, and
 * which players share a team is shuffled.
 */
export function splitTeams(players: number, teams: number, random: Random): number[] {
  const slots = Array.from({ length: players }, (_, i) => i % teams);
  // Fisher-Yates.
  for (let i = slots.length - 1; i > 0; i--) {
    const j = below(i + 1, random);
    [slots[i], slots[j]] = [slots[j]!, slots[i]!];
  }
  return slots;
}

/** What the wheel does: the slice it stops on, and how far it turns to get there. */
export interface Spin {
  /** The winning slice, 0 to players - 1. */
  index: number;
  /** Degrees the wheel turns clockwise from rest, so that slice ends under the pointer at the top. */
  degrees: number;
}

/**
 * A spin of a wheel of `players` equal slices, slice 0 starting at the top
 * and the rest following clockwise. It turns 4 to 7 whole turns, then the
 * rest of the way so the middle of the winning slice ends under the pointer.
 */
export function spin(players: number, random: Random): Spin {
  const index = below(players, random);
  const slice = 360 / players;
  const turns = 4 + below(4, random);
  return { index, degrees: turns * 360 + (360 - (index + 0.5) * slice) };
}

/** How long a wheel spin takes, in milliseconds: 3.5 to 7 seconds, so no two spins feel alike. */
export const spinMs = (random: Random): number => 3500 + Math.floor(random() * 3500);

/** The wheel's ease, from 0 to 1: quick off the line, then slowing for the last stretch (a quintic ease-out). */
export const spinEase = (t: number): number => 1 - (1 - t) ** 5;

/** How long a hot potato runs, in milliseconds: between `min` and `max`, not announced. */
export const potatoMs = (random: Random, min = 10000, max = 40000): number => min + Math.floor(random() * (max - min));

/**
 * The gap between hot potato's beats `elapsed` milliseconds in: 440 at the
 * start, quickening to 150 over the first 8 seconds, then steady, so the pace
 * never says how long is left.
 */
export const potatoBeatMs = (elapsed: number): number => 440 - 290 * Math.min(1, Math.max(0, elapsed) / 8000);

/** Which card is the 1st of a deal of `players` face-down cards. */
export const dealCards = (players: number, random: Random): number => below(players, random);

/** The finger that goes first, out of the fingers' ids. */
export function pickFinger<T>(fingers: readonly T[], random: Random): T {
  return fingers[below(fingers.length, random)]!;
}

/** Each finger's team (0 to teams - 1), in the order given: sizes differ by at most one. */
export const fingerTeams = (fingers: number, teams: number, random: Random): number[] =>
  splitTeams(fingers, teams, random);
