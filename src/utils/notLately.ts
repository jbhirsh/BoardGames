/**
 * The fortune draw's odds: games not played for longer come up more often ("Favor games we haven't
 * played lately", owner only). Pure: today, the last days played and the random source are passed in.
 */

import { daysBetween, lastPlayed, playKey } from './playLog';

/** A game never logged weighs a year's wait, more than any logged one. */
export const NEVER_WEIGHT = 365;

/** A game's odds against the others': the days it has waited, from 1 (played today, or a day still ahead). */
export const waitWeight = (last: string | undefined, today: string): number =>
  last === undefined ? NEVER_WEIGHT : Math.min(Math.max(0, daysBetween(last, today)) + 1, NEVER_WEIGHT - 1);

/** The last day each game was played, any part of it, and each of its parts. */
export function lastDays(
  plays: readonly { gameId: string; part: string; playedOn: string }[],
): ReadonlyMap<string, string> {
  const days = new Map<string, string>();
  for (const { gameId, part, playedOn } of plays)
    for (const key of [playKey(gameId), playKey(gameId, part)])
      if (playedOn > (days.get(key) ?? '')) days.set(key, playedOn);
  return days;
}

/**
 * Up to `count` different items of `pool`, each likelier the more it weighs. In random places, so
 * the first card isn't the likeliest.
 */
export function dealWeighted<T>(
  pool: readonly T[],
  count: number,
  weight: (item: T) => number,
  random: () => number,
): T[] {
  const left = [...pool];
  const hand: T[] = [];
  while (left.length > 0 && hand.length < count) {
    let roll = random() * left.reduce((sum, item) => sum + weight(item), 0);
    // -1, the last one, takes what rounding leaves over.
    const at = left.findIndex((item) => (roll -= weight(item)) < 0);
    const [drawn] = left.splice(at, 1);
    hand.splice(Math.floor(random() * (hand.length + 1)), 0, drawn);
  }
  return hand;
}

/** "Last played 4 months ago", or "No plays logged yet". */
export const lastPlayedLine = (last: string | undefined, today: string): string =>
  last === undefined ? 'No plays logged yet' : lastPlayed(last, today);
