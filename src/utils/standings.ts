// Places for the score pads: total, then tie-breaks; all level shares.

/** A tie-break: what it's called in a note, and each player's value, more being better. */
import { must } from '../../shared/must.ts';

export interface TieBreak {
  /** As the note reads it, "broken on tickets completed". */
  label: string;
  values: readonly number[];
  /** A value as the note shows it; the number itself when absent. */
  show?: (value: number) => string;
}

/**
 * Places from `totals` (higher better; negate if lowest wins), then tie-breaks. Ties share and skip
 * ("1st, 1st, 3rd").
 */
export function places(totals: readonly number[], breaks: readonly TieBreak[] = []): number[] {
  const keys = totals.map((total, i) => [total, ...breaks.map((b) => must(b.values[i]))]);
  const beats = (a: number[], b: number[]) => {
    for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return must(a[k]) > must(b[k]);
    return false;
  };
  return keys.map((mine) => 1 + keys.filter((theirs) => beats(theirs, mine)).length);
}

/** "A and B", "A, B and C": for two or more names, as only players sharing a place are named. */
function names(list: readonly string[]): string {
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const last = n % 10;
  return `${n}${!teen && last === 1 ? 'st' : !teen && last === 2 ? 'nd' : !teen && last === 3 ? 'rd' : 'th'}`;
}

/**
 * A sentence per shared total on which tie-break settled it. `shown` is displayed totals; `shared`
 * ends unsettled ties, given the place, for uncounted rules.
 */
export function tieNotes(
  players: readonly string[],
  shown: readonly string[],
  totals: readonly number[],
  breaks: readonly TieBreak[],
  shared: (place: string) => string = (place) => `so they share ${place} place`,
): string[] {
  const placed = places(totals, breaks);
  const notes: string[] = [];
  for (const total of [...new Set(totals)].sort((a, b) => b - a)) {
    const tied = totals.flatMap((t, i) => (t === total ? [i] : []));
    if (tied.length < 2) continue;
    const who = names(tied.map((i) => must(players[i])));
    const settles = breaks.find((b) => tied.some((i) => b.values[i] !== b.values[must(tied[0])]));
    if (!settles) {
      notes.push(
        `${who} tie on ${shown[must(tied[0])]}${breaks.length ? ' and every tie-break' : ''}, ${shared(ordinal(must(placed[must(tied[0])])))}.`,
      );
      continue;
    }
    const still = [...new Set(tied.map((i) => placed[i]))]
      .map((place) => tied.filter((i) => placed[i] === place))
      .filter((group) => group.length > 1)
      .map(
        (group) =>
          ` ${names(group.map((i) => must(players[i])))} still share ${ordinal(must(placed[must(group[0])]))}.`,
      );
    const value = (i: number) => (settles.show ?? String)(must(settles.values[i]));
    const counts = tied.map((i) => `${players[i]} ${value(i)}`).join(', ');
    notes.push(`${who} tie on ${shown[must(tied[0])]}, broken on ${settles.label}: ${counts}.${still.join('')}`);
  }
  return notes;
}
