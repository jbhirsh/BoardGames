// The scoring of the Score Calculators drawn from a game's stored card
// (data/gameCards.ts): a scoreboard's rounds and a score sheet's categories.
// Pure, as components/ScoreboardPad.tsx and SheetPad.tsx draw them.
import type { CalculatorJson, SheetCategoryJson } from '../data/gameCards';
import { num } from './scoreInput';

type Scoreboard = Extract<CalculatorJson, { type: 'scoreboard' }>;
type Sheet = Extract<CalculatorJson, { type: 'sheet' }>;

/** Where a scoreboard game stands: each player's total, whether it has ended, and who is ahead. */
export interface BoardStanding {
  totals: number[];
  over: boolean;
  /** Everyone level on the best total (all of them before a round is in); crowned once the game is over. */
  leaders: number[];
}

/** The score that ends the game for `players`: the card's count for them where it has one, else its one target. */
export function boardTarget(rules: Scoreboard, players: number): number | null {
  return rules.targetByCount?.find((t) => t.players === players)?.target ?? rules.target;
}

/**
 * Totals are the card's start plus every round. The game ends after its set rounds, or once a total reaches the
 * target (past it, going up; down to it, for a count-down start above it).
 * The best total is the highest, the lowest where the direction is low. A card with
 * neither rounds nor a target never ends by itself.
 */
export function boardStanding(
  rules: Scoreboard,
  rounds: readonly (readonly number[])[],
  players: number,
): BoardStanding {
  const start = rules.start ?? 0;
  const target = boardTarget(rules, players);
  const totals = Array.from({ length: players }, (_, i) => rounds.reduce((sum, r) => sum + (r[i] ?? 0), start));
  const best = rules.direction === 'low' ? Math.min(...totals) : Math.max(...totals);
  const leaders = totals.flatMap((t, i) => (t === best ? [i] : []));
  let over = false;
  if (rounds.length > 0) {
    if (rules.rounds !== null) over = rounds.length >= rules.rounds;
    else if (target !== null) {
      const down = start > target;
      over = totals.some((t) => (down ? t <= target : t >= target));
    }
  }
  return { totals, over, leaders };
}

/** A category's points for what was typed: the box's points, or for a rate the count turned into points. */
export function categoryPoints(category: SheetCategoryJson, typed: string | undefined): number {
  const n = num(typed ?? '');
  const { rate } = category;
  return rate ? Math.floor(Math.max(0, n) / rate.count) * rate.points : n;
}

/**
 * A player's points in every category, in the card's order, and their total.
 * `holds` is the ids of the held categories (Longest Road) they have: each is
 * the points the card gives to whoever holds it, and nothing otherwise.
 */
export function sheetTotals(
  rules: Sheet,
  values: Readonly<Record<string, string>>,
  holds: readonly string[] = [],
): { points: number[]; total: number } {
  const points = rules.categories.map((c) =>
    c.held === null ? categoryPoints(c, values[c.id]) : holds.includes(c.id) ? c.held : 0,
  );
  return { points, total: points.reduce((a, b) => a + b, 0) };
}

/** A label's last word as one thing, for a rate of one: "Tucked cards" is "tucked card", "Unused food" stays. */
const oneOf = (label: string): string =>
  /(?:ss|us|is)$/.test(label)
    ? label
    : label.replace(
        /(x|ch|sh)es$|ies$|s$/,
        (ending, hiss: string | undefined) => hiss ?? (ending === 'ies' ? 'y' : ''),
      );

/** What a rate says in words, under its label: "2 unused food = 1 pt", "1 tucked card = 1 pt". */
export const rateNote = (category: SheetCategoryJson & { rate: NonNullable<SheetCategoryJson['rate']> }): string => {
  const label = category.label.toLowerCase();
  return `${category.rate.count} ${category.rate.count === 1 ? oneOf(label) : label} = ${category.rate.points} ${category.rate.points === 1 ? 'pt' : 'pts'}`;
};

/** Whether saved text is a scoreboard game as the pad writes it: names, a row of numbers a round and whether it started. */
export function readBoardSave(
  v: unknown,
  seats: { min: number; max: number },
): { names: string[]; rounds: number[][]; started: boolean } | null {
  if (typeof v !== 'object' || v === null) return null;
  const { names, rounds, started } = v as Record<string, unknown>;
  if (
    !Array.isArray(names) ||
    names.length < seats.min ||
    names.length > seats.max ||
    !names.every((n: unknown): n is string => typeof n === 'string') ||
    !Array.isArray(rounds) ||
    typeof started !== 'boolean'
  )
    return null;
  const row = (r: unknown): r is number[] =>
    Array.isArray(r) && r.length === names.length && r.every((n: unknown) => Number.isInteger(n));
  return rounds.every(row) ? { names, rounds, started } : null;
}
