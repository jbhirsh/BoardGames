import { must } from '../../shared/must.ts';
/**
 * The first-player picker's pure choices (#422): who starts and team splits. Functions take
 * `random` in [0, 1); no clocks or globals.
 */

/** A source of numbers in [0, 1). */
export type Random = () => number;

/** The ways to pick, in the order the way menu lists them. */
export const WAYS = ['wheel', 'potato', 'cards', 'fingers'] as const;
export type Way = (typeof WAYS)[number];

/** Picker player limits, and trackable fingers (iPhones follow about five). */
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 20;
export const MAX_FINGERS = 5;

export const clampPlayers = (n: number): number => Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(n)));

/** Offered ways: Fingers only if the phone holds all, never in team games. */
export const waysFor = (players: number, team = false): readonly Way[] =>
  players <= MAX_FINGERS && !team ? WAYS : WAYS.filter((w) => w !== 'fingers');

/** A whole number from 0 up to, not including, `n`. */
const below = (n: number, random: Random): number => Math.min(n - 1, Math.floor(random() * n));

/** Who goes first, as an index 0 to count - 1. */
export const pickIndex = (count: number, random: Random): number => below(count, random);

/** What the wheel does: the slice it stops on, and how far it turns to get there. */
export interface Spin {
  /** The winning slice, 0 to players - 1. */
  index: number;
  /** Degrees the wheel turns clockwise from rest, so that slice ends under the pointer at the top. */
  degrees: number;
}

/** A wheel spin: slice 0 at top, clockwise; 4–7 turns, ending mid-winning-slice at the pointer. */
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

/** Hot potato's beat gap: 440ms quickening to 150 over 8 seconds, then steady, hinting nothing. */
export const potatoBeatMs = (elapsed: number): number => 440 - 290 * Math.min(1, Math.max(0, elapsed) / 8000);

/** Which card is the 1st of a deal of `players` face-down cards. */
export const dealCards = (players: number, random: Random): number => below(players, random);

/** The finger that goes first, out of the fingers' ids. */
export function pickFinger<T>(fingers: readonly T[], random: Random): T {
  return must(fingers[below(fingers.length, random)]);
}
