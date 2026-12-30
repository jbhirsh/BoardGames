// Scores `hands` cards (data/gameCards.ts) via a fixed interpreter that runs nothing stored:
// numbers, inputs, seat sums, + - * and comparisons. Pure (HandsPad).
import type { CalculatorJson, HandCondition, HandRuleJson, HandTo, HandValue } from '../data/gameCards';
import { must } from '../../shared/must.ts';

export type Hands = Extract<CalculatorJson, { type: 'hands' }>;

/** What was entered for one hand: each hand-wide input, and each seat's. A tick is 1 or 0, a pick is the side (0 or 1). */
export interface HandEntry {
  hand: Record<string, number>;
  seats: Record<string, number>[];
}

/** Each counter's value for each of the two sides, kept from hand to hand. */
export type Carry = Record<string, [number, number]>;

export interface HandScore {
  /** What each side scored in the hand, counters' penalties included. */
  points: [number, number];
  carry: Carry;
}

type Side = 0 | 1;

/** Where a value is read: the hand, or a seat, and the side a rule is for. */
interface At {
  seat: number | null;
  side: Side | null;
}

const other = (side: Side): Side => (side === 0 ? 1 : 0);

/** The seats (indexes) on a side: the card's, or none for a game that scores by the hand. */
function seatsOf(card: Hands, side: Side): number[] {
  return (card.seats?.[side] ?? []).map((n) => n - 1);
}

function valueOf(card: Hands, entry: HandEntry, v: HandValue, at: At): number {
  if (typeof v === 'number') return v;
  if ('in' in v) return (at.seat === null ? entry.hand[v.in] : entry.seats[at.seat]?.[v.in]) ?? 0;
  if ('sum' in v) {
    if (at.side === null) return 0;
    const seats = seatsOf(card, at.side).filter((s) =>
      (v.where ?? []).every((c) => holds(card, entry, c, { seat: s, side: at.side })),
    );
    return seats.reduce((total, s) => total + (entry.seats[s]?.[v.sum] ?? 0), 0);
  }
  const a = valueOf(card, entry, v.a, at);
  const b = valueOf(card, entry, v.b, at);
  return v.op === '+' ? a + b : v.op === '-' ? a - b : a * b;
}

function holds(card: Hands, entry: HandEntry, c: HandCondition, at: At): boolean {
  const a = valueOf(card, entry, c.a, at);
  const b = valueOf(card, entry, c.b, at);
  switch (c.cmp) {
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '=':
      return a === b;
    case '>=':
      return a >= b;
    default:
      return a > b;
  }
}

/** The side a rule's points go to, or null when the rule names none that holds here. */
function sideOf(to: HandTo, entry: HandEntry, at: At): Side | null {
  if (to === 'self') return at.side;
  if (to === 'other') return at.side === null ? null : other(at.side);
  const picked = 'pick' in to ? entry.hand[to.pick] : entry.hand[to.otherThan];
  if (picked !== 0 && picked !== 1) return null;
  return 'pick' in to ? picked : other(picked);
}

/** The side of a seat: the one whose seats list it. */
const sideOfSeat = (card: Hands, seat: number): Side => (seatsOf(card, 0).includes(seat) ? 0 : 1);

/**
 * Per seat, side, then hand: the first passing rule scores, adding points and counters; full counters drop
 * and pay, repeatedly.
 */
export function scoreHand(card: Hands, entry: HandEntry, carry: Carry): HandScore {
  const points: [number, number] = [0, 0];
  const counters: Carry = Object.fromEntries(
    card.counters.map((c) => [c.id, [...(carry[c.id] ?? [0, 0])] as [number, number]]),
  );
  const apply = (rule: HandRuleJson, at: At) => {
    for (const g of rule.give) {
      const side = sideOf(g.to, entry, at);
      if (side !== null) points[side] += valueOf(card, entry, g.points, at);
    }
    for (const c of rule.counters) {
      const side = at.side;
      if (side !== null && counters[c.id]) must(counters[c.id])[side] += valueOf(card, entry, c.add, at);
    }
  };
  const first = (kind: HandRuleJson['for'], at: At) => {
    const rule = card.rules.find((r) => r.for === kind && r.when.every((c) => holds(card, entry, c, at)));
    if (rule) apply(rule, at);
  };
  const seatCount = Math.max(0, ...(card.seats?.flat() ?? []));
  for (let seat = 0; seat < seatCount; seat++) first('seat', { seat, side: sideOfSeat(card, seat) });
  for (const side of [0, 1] as const) first('side', { seat: null, side });
  first('hand', { seat: null, side: null });
  for (const c of card.counters)
    for (const side of [0, 1] as const) {
      const times = Math.floor(must(counters[c.id])[side] / c.at);
      if (times > 0) {
        must(counters[c.id])[side] -= times * c.at;
        points[side] += times * c.points;
      }
    }
  return { points, carry: counters };
}

/** Every hand's points and the totals, replaying the hands in order with the counters carried. */
export function scoreHands(
  card: Hands,
  entries: readonly HandEntry[],
): { rows: [number, number][]; totals: [number, number]; carry: Carry } {
  let carry: Carry = {};
  const totals: [number, number] = [0, 0];
  const rows = entries.map((entry) => {
    const hand = scoreHand(card, entry, carry);
    carry = hand.carry;
    totals[0] += hand.points[0];
    totals[1] += hand.points[1];
    return hand.points;
  });
  return { rows, totals, carry };
}

const isNumberRecord = (v: unknown): v is Record<string, number> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every((n: unknown) => Number.isInteger(n));

/** A hand's inputs as typed, hand-wide and per seat (pick "0"/"1", tick "1"). */
export interface HandsDraft {
  hand: Record<string, string>;
  seats: Record<string, string>[];
}

const hasText = (record: Record<string, string>) => Object.values(record).some((v) => v !== '');

export const isBlankHands = ({ hand, seats }: HandsDraft): boolean => !hasText(hand) && !seats.some(hasText);

const isTextRecord = (v: unknown): v is Record<string, string> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every((t: unknown) => typeof t === 'string');

/** A saved form for a table of `seatCount`, or null where it isn't one. */
function readHandsDraft(v: unknown, seatCount: number): HandsDraft | null {
  if (typeof v !== 'object' || v === null) return null;
  const { hand, seats } = v as Record<string, unknown>;
  return isTextRecord(hand) && Array.isArray(seats) && seats.length === seatCount && seats.every(isTextRecord)
    ? { hand, seats }
    : null;
}

/** A saved hands game (names, HandEntry rows, started), else null for fresh. `seats` is what names fill. */
export function readHandsSave(
  v: unknown,
  seatCount: number,
  /** The names kept: one a seat, or one a side for a game with no seats. */
  nameCount = seatCount || 2,
): { names: string[]; rounds: HandEntry[]; started: boolean; draft?: HandsDraft } | null {
  if (typeof v !== 'object' || v === null) return null;
  const { names, rounds, started, draft } = v as Record<string, unknown>;
  if (
    !Array.isArray(names) ||
    names.length !== nameCount ||
    !names.every((n: unknown): n is string => typeof n === 'string') ||
    !Array.isArray(rounds) ||
    typeof started !== 'boolean'
  )
    return null;
  const entry = (r: unknown): r is HandEntry => {
    if (typeof r !== 'object' || r === null) return false;
    const { hand, seats } = r as Record<string, unknown>;
    return isNumberRecord(hand) && Array.isArray(seats) && seats.length === seatCount && seats.every(isNumberRecord);
  };
  if (!rounds.every(entry)) return null;
  const form = readHandsDraft(draft, seatCount);
  return { names, rounds, started, ...(form && { draft: form }) };
}
