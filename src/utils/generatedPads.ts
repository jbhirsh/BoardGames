// Scoring for stored-card calculators (data/gameCards.ts): scoreboard rounds, hand totals and a
// rate's wording. Pure (ScoreboardPad, utils/pad.ts).
import type { CalculatorJson, SheetCategoryJson } from '../data/gameCards';
import { num } from './scoreInput';

type Scoreboard = Extract<CalculatorJson, { type: 'scoreboard' }>;

/** Where a scoreboard game stands: each player's total, whether it has ended, and who is ahead. */
export interface BoardStanding {
  totals: number[];
  over: boolean;
  /** Everyone level on the best total (all of them before a round is in); shaded once the game is over. */
  leaders: number[];
}

/** The end score for `players`: the card's per-count one, else its target. */
export function boardTarget(rules: Scoreboard, players: number): number | null {
  return rules.targetByCount?.find((t) => t.players === players)?.target ?? rules.target;
}

/**
 * Totals are start plus rounds. Ends after set rounds or reaching the target (down, for high starts). Best is
 * highest, or lowest if low. Without rounds or target, never ends.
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

const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);

/** Marks who went out in `wentOut` rounds; others' entries are leftover points. */
export const WENT_OUT = -1;

/** A saved `wentOut` round as scores: whoever went out takes what the others are left holding. */
export function wentOutScores(round: readonly number[]): number[] {
  // A round saved before its game asked who went out holds typed scores, with nobody marked.
  if (!round.includes(WENT_OUT)) return [...round];
  const left = sum(round.filter((n) => n !== WENT_OUT));
  return round.map((n) => (n === WENT_OUT ? left : 0));
}

/** Who shot the moon (scores nothing, others the whole hand), or null. */
export function moonShooter(round: readonly number[], points: number): number | null {
  const at = round.indexOf(0);
  return at >= 0 && round.every((n, i) => n === (i === at ? 0 : points)) ? at : null;
}

/** The hand where `shooter` takes every point. */
export const moonScores = (players: number, shooter: number, points: number): number[] =>
  Array.from({ length: players }, (_, i) => (i === shooter ? 0 : points));

/** A picked round's scores: each named player gets their pick's points, and nobody else any. */
export function pickScores(
  picks: readonly { points: number }[],
  named: readonly (number | null)[],
  players: number,
): number[] {
  return Array.from({ length: players }, (_, i) => picks.reduce((n, p, k) => n + (named[k] === i ? p.points : 0), 0));
}

/** Who a saved round named for each pick, or null where nobody was. */
export const namedIn = (picks: readonly { points: number }[], round: readonly number[]): (number | null)[] =>
  picks.map((p) => {
    const at = round.indexOf(p.points);
    return at < 0 ? null : at;
  });

/** A fixed-total hand's mismatch, once filled or over; still saveable for unknown variations. */
export function handIssue(typed: readonly string[], total: { points: number; moon: boolean }): string | null {
  const so = sum(typed.map(num));
  if (typed.some((t) => t === '') && so < total.points) return null;
  if (total.moon && so === total.points && typed.some((t) => num(t) === total.points))
    return `One player took all ${total.points}: did they shoot the moon? Say who above, and everyone else scores ${total.points} instead.`;
  return so === total.points ? null : `These add up to ${so}. A hand holds ${total.points}.`;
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
export const rateNote = (
  category: Partial<SheetCategoryJson> & { label: string; rate: NonNullable<SheetCategoryJson['rate']> },
): string => {
  const label = category.label.toLowerCase();
  return `${category.rate.count} ${category.rate.count === 1 ? oneOf(label) : label} = ${category.rate.points} ${category.rate.points === 1 ? 'pt' : 'pts'}`;
};

/** The scoreboard's form as typed: its boxes, who went out or was named, and who shot the moon (-1: none). */
export interface BoardDraft {
  boxes: string[];
  out: number | null;
  moon: number;
  named: (number | null)[];
}

export const isBlankBoard = ({ boxes, out, moon, named }: BoardDraft): boolean =>
  boxes.every((b) => b === '') && out === null && moon === -1 && named.every((n) => (n ?? null) === null);

/** A saved form for `players`, or null where it isn't one. */
function readBoardDraft(v: unknown, players: number): BoardDraft | null {
  if (typeof v !== 'object' || v === null) return null;
  const { boxes, out, moon, named } = v as Record<string, unknown>;
  const seat = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < players;
  return Array.isArray(boxes) &&
    boxes.length === players &&
    boxes.every((b: unknown): b is string => typeof b === 'string') &&
    (out === null || seat(out)) &&
    (moon === -1 || seat(moon)) &&
    Array.isArray(named) &&
    named.every((n: unknown): n is number | null => n === null || seat(n))
    ? { boxes, out, moon: moon as number, named }
    : null;
}

/** Whether saved text is a valid scoreboard game. */
export function readBoardSave(
  v: unknown,
  seats: { min: number; max: number },
): { names: string[]; rounds: number[][]; started: boolean; ended?: true; draft?: BoardDraft } | null {
  if (typeof v !== 'object' || v === null) return null;
  const { names, rounds, started, ended, draft } = v as Record<string, unknown>;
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
  if (!rounds.every(row)) return null;
  const form = readBoardDraft(draft, names.length);
  // `ended`: the table called a game with no end score over.
  return { names, rounds, started, ...(ended === true && { ended }), ...(form && { draft: form }) };
}
