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

/**
 * The ways this screen offers, and the one it shows. Fingers needs a touch screen. A saved way that
 * isn't offered is kept, and the wheel stands in.
 */
export function offeredWays(saved: Way, players: number, team: boolean, touch: boolean) {
  const ways = waysFor(players, team).filter((w) => touch || w !== 'fingers');
  return { ways, shownWay: ways.includes(saved) ? saved : ('wheel' satisfies Way) };
}

/** A whole number from 0 up to, not including, `n`. */
const below = (n: number, random: Random): number => Math.min(n - 1, Math.floor(random() * n));

/** Who goes first, as an index 0 to count - 1. */
export const pickIndex = (count: number, random: Random): number => below(count, random);

/**
 * How long a hot potato runs, in milliseconds, not announced. It is shorter for fewer players:
 * 8 to 16 seconds for 2 and 9 to 20 for 3. From 4 it starts at 10. The longest grows to 40.
 */
export function potatoMs(random: Random, players: number): number {
  const min = Math.min(10000, 6000 + 1000 * players);
  const max = Math.min(40000, 8000 + 4000 * players);
  return min + Math.floor(random() * (max - min));
}

/** Hot potato's beat gap: 440ms quickening to 150 over 8 seconds, then steady, hinting nothing. */
export const potatoBeatMs = (elapsed: number): number => 440 - 290 * Math.min(1, Math.max(0, elapsed) / 8000);

/** Which card is the 1st of a deal of `players` face-down cards. */
export const dealCards = (players: number, random: Random): number => below(players, random);

/** The finger that goes first, out of the fingers' ids. */
export function pickFinger<T>(fingers: readonly T[], random: Random): T {
  return must(fingers[below(fingers.length, random)]);
}
