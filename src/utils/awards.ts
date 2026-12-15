import type { Award } from '../data/types';

/** The results an owner can give an award, best first in the picker's order. */
export const AWARD_RESULTS = ['Nominee', 'Finalist', 'Winner'] as const;

/** An award the owner keeps on a game: what the edit sheet holds and Save sends. */
export interface OwnAward {
  name: string;
  year: number;
  result: string;
}

/** How much a result counts when the same award and year is listed twice: a win beats a nomination. */
const WEIGHT: Record<string, number> = { Winner: 3, Inductee: 3, Finalist: 2, Nominee: 1 };
const weight = (result: string) => WEIGHT[result] ?? 0;

/** Whether a result is a win (BoardGameGeek's own words for one are "Winner"; a hall of fame's is "Inductee"). */
export const isWin = (result: string) => weight(result) === 3;

/** An award and year as one key: letters and digits only, lower case, so "Spiel des Jahres" and "spiel-des-jahres" are one. */
export const awardKey = (name: string, year: number) => `${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')}:${year}`;

/** The owner's awards with `added` in, newest year first; one already listed for that award and year keeps the better result. */
export function mergeAwards(own: readonly OwnAward[], added: readonly OwnAward[]): OwnAward[] {
  const byKey = new Map<string, OwnAward>();
  for (const a of [...own, ...added]) {
    const key = awardKey(a.name, a.year);
    const had = byKey.get(key);
    // A tie (a Winner and an Inductee count the same) keeps the result that sorts first, so the order given never changes the answer.
    if (
      !had ||
      weight(a.result) > weight(had.result) ||
      (weight(a.result) === weight(had.result) && a.result < had.result)
    )
      byKey.set(key, a);
  }
  return [...byKey.values()].sort((a, b) => b.year - a.year || a.name.localeCompare(b.name));
}

/** What the Awards row says: "11 wins · 7 nominations", or "None". */
export function awardsSummary(all: readonly Pick<Award, 'result'>[]): string {
  const wins = all.filter((a) => isWin(a.result)).length;
  const nominations = all.length - wins;
  const parts = [
    wins > 0 && `${wins} ${wins === 1 ? 'win' : 'wins'}`,
    nominations > 0 && `${nominations} ${nominations === 1 ? 'nomination' : 'nominations'}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'None';
}

/** Whether two lists hold the same awards, in any order. */
export function sameAwards(a: readonly OwnAward[], b: readonly OwnAward[]): boolean {
  if (a.length !== b.length) return false;
  const key = (x: OwnAward) => `${awardKey(x.name, x.year)}:${x.result}`;
  const have = new Set(a.map(key));
  return b.every((x) => have.has(key(x)));
}
