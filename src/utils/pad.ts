// The score sheet's sums (data/pads.ts): each row's points, a player's total, the places and the sum
// shown over the keys. Pure (ScoreTable, EndPad, TablePad).
import { trimEndOf } from '../../shared/trim';
import type { PadField, PadOptions, PadSpec, PadTie } from '../data/pads';
import { num, showScore } from './scoreInput';
import { places, type TieBreak } from './standings';
import { must } from '../../shared/must.ts';

/** What was entered in each row's square, by the row's id. */
export type PadValues = Readonly<Record<string, string>>;

/** The rows on this table's sheet. */
export const fieldsFor = (spec: PadSpec, options: PadOptions): readonly PadField[] =>
  spec.fields.filter((f) => f.when === undefined || options.has(f.when));

/** A row's text as entered, or what a new player starts with. */
export const entered = (field: PadField, values: PadValues): string => values[field.id] ?? field.start ?? '';

/** The tickets in a square's text, "21+8-9": each one's points as typed, and whether it was made. */
export function ticketsIn(text: string): { points: string; made: boolean }[] {
  return [...text.matchAll(/([+-]?)(\d+)|[+-]/g)].map((m) => ({
    points: m[2] ?? '',
    made: !m[0].startsWith('-'),
  }));
}

/** What a square of tickets or cards adds up to. */
const sumIn = (text: string) => ticketsIn(text).reduce((sum, t) => sum + (t.made ? 1 : -1) * num(t.points), 0);

/** What a row that doubles others multiplies them by: 4 with two Hot Sauce Bosses. */
export const timesOf = (field: PadField, values: PadValues) => 2 ** num(entered(field, values));

/** What the rows a row doubles add up to before it does. */
const doubled = (rows: readonly string[], values: PadValues) =>
  rows.reduce((sum, id) => sum + sumIn(values[id] ?? ''), 0);

/** What each one entered is worth, where another row says. */
const worthOf = ({ of = '', per = 1 }: NonNullable<PadField['points']>, values: PadValues) =>
  Math.floor(num(values[of] ?? '') / per);

/** A row's points for what was entered. `held` is whether this player holds a `holder`'s card. */
export function fieldPoints(field: PadField, values: PadValues, held = false): number {
  const { input, points } = field;
  const text = entered(field, values);
  if (input === 'tickets') return sumIn(text);
  if (field.doubles) return doubled(field.doubles, values) * (timesOf(field, values) - 1);
  if (!points) return num(text);
  if (input === 'holder') return held ? points.each : 0;
  if (input === 'set') return points.each * Math.min(...must(field.set).map((id) => num(values[id] ?? '')));
  const n = Math.max(0, num(text));
  if (points.squared) return n * n * points.each;
  if (points.of) return n * worthOf(points, values) * points.each;
  // Adding 0 keeps none of something that costs points at 0, not -0.
  return Math.floor(n / (points.per ?? 1)) * points.each + 0;
}

/** A player's points by row and in total. */
export function padTotals(
  fields: readonly PadField[],
  values: PadValues,
  holds: readonly string[] = [],
): { points: number[]; total: number } {
  const points = fields.map((f) => fieldPoints(f, values, holds.includes(f.id)));
  return { points, total: points.reduce((a, b) => a + b, 0) };
}

/** What a game calls its points, when its pad doesn't say: what its rules mention most. */
export function unitIn(lines: readonly { text: string }[]): string {
  const text = lines.map((l) => l.text).join('\n');
  const times = (word: RegExp) => text.match(word)?.length ?? 0;
  const vp = times(/\bVPs?\b|victory points?\b/gi);
  const points = times(/\bpoints?\b/gi) - times(/victory points?\b/gi);
  const money = times(/\$\d/g);
  if (money > vp + points) return '$';
  return vp > points ? 'VP' : 'points';
}

/** A number with its unit: "1 VP", "\u22121 point", "$3". */
export function amount(n: number, unit: string): string {
  if (unit === '$') return `${n < 0 ? '\u2212' : ''}$${Math.abs(n)}`;
  return `${showScore(n)} ${Math.abs(n) === 1 ? unit.replace(/s$/, '') : unit}`;
}

/** A tickets square's sum: "7 − 4 points". */
function ticketSum(text: string, note: string, unit: string): string {
  const tickets = ticketsIn(text);
  if (!tickets.length) return note;
  const sum = tickets
    .map((t, i) => `${t.made ? (i ? '+ ' : '') : i ? '\u2212 ' : '\u2212'}${t.points}`)
    .join(' ')
    .trim();
  // A sign just typed waits for its ticket.
  return /\d$/.test(sum) ? `${sum} ${unit}` : sum;
}

/** What a row's squares are worth: the sum of the player's own count, or the row's rate while it's empty. */
function rateText(points: NonNullable<PadField['points']>, n: number, note: string, values: PadValues, unit: string) {
  const { each, per = 1, of, squared } = points;
  if (n === 0) {
    if (note) return note;
    if (squared) return 'Worth its count, squared';
    return `${amount(each, unit)} ${per === 1 ? 'each' : `for every ${per}`}`;
  }
  if (squared) return `${n} × ${amount(n, unit)}`;
  if (of) return `${n} × ${amount(worthOf(points, values), unit)}`;
  return `${n}${per === 1 ? '' : ` ÷ ${per}`} × ${amount(each, unit)}`;
}

/** What a player's square says of its own points: "3 × 4 VP", "21 + 8 − 9 points". What one is worth while it's empty. */
export function sumText(field: PadField, values: PadValues, unit: string): string {
  const { input, points, note = '' } = field;
  const text = entered(field, values);
  if (input === 'tickets') return ticketSum(text, note, unit);
  if (field.doubles && num(text)) {
    const before = doubled(field.doubles, values);
    const times = timesOf(field, values);
    return `${showScore(before)} × ${times} = ${amount(before * times, unit)}`;
  }
  if (!points || field.counted || input === 'tick' || input === 'holder') return note;
  return rateText(points, num(text), note, values, unit);
}

/** Each player's place: total first (lowest first where `best` is low), then the tie-breaks. */
export const padPlaces = (spec: PadSpec, totals: readonly number[], ties: readonly TieBreak[]): number[] =>
  places(spec.best === 'low' ? totals.map((t) => -t) : totals, ties);

/** The spec's tie-breaks on the rows this table plays with, more always being better. */
export function padTies(
  spec: PadSpec,
  fields: readonly PadField[],
  players: readonly { values: PadValues; holds: readonly string[] }[],
): TieBreak[] {
  const sign = spec.best === 'low' ? -1 : 1;
  const value = ({ by }: PadTie, field: PadField, values: PadValues, held: boolean) => {
    if (by === 'made') return ticketsIn(entered(field, values)).filter((t) => t.made && num(t.points) > 0).length;
    return by === 'entered' ? num(entered(field, values)) : sign * fieldPoints(field, values, held);
  };
  return (spec.ties ?? []).flatMap((tie) => {
    const field = fields.find((f) => f.id === tie.id);
    if (!field) return [];
    return [
      {
        label: tie.label ?? field.label,
        values: players.map((p) => value(tie, field, p.values, p.holds.includes(field.id))),
        ...(tie.held && { show: (n: number) => (n > 0 ? 'has it' : "doesn't") }),
      },
    ];
  });
}

/** The most a square takes when its row doesn't say. */
const MOST = 9999;
/** The most one ticket is worth has two digits. */
const TICKET_DIGITS = 2;

/** The most cards in one square: a meal of every Ingredient. */
const MOST_CARDS = 24;

/** A key on the pad: a digit, Delete, or a sign (a ticket made or missed; a number below zero). */
export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'delete' | '+' | '-';

/** A tickets square after a key: a digit goes on the last ticket. A sign, or a square's first digit, starts the next. */
function ticketKey(text: string, key: PadKey, fresh: boolean): string {
  if (key === 'delete') return text.slice(0, -1);
  if (key === '+' || key === '-') return text.replace(/[+-]$/, '') + key;
  if (fresh && /\d$/.test(text)) return `${text}+${key}`;
  const digits = text.slice(trimEndOf(text, /\d/).length);
  return digits.length < TICKET_DIGITS ? text + key : text;
}

/** A card square after a key: each tap adds the row's card, Delete takes one back. */
function cardKey(card: string, text: string, key: PadKey): string {
  if (key === 'delete') return text.slice(0, -2);
  return text.length < 2 * MOST_CARDS && /[1-9]/.test(key) ? text + card + key : text;
}

/** A square's text after a key. `fresh`: the square was just opened, so a digit replaces what it had. */
export function pressKey(field: PadField, text: string, key: PadKey, fresh: boolean): string {
  if (field.cards) return cardKey(field.cards, text, key);
  if (field.input === 'tickets') return ticketKey(text, key, fresh);
  if (key === 'delete') return fresh ? '' : text.slice(0, -1);
  if (key === '+') return text;
  if (key === '-') return text.startsWith('-') ? text.slice(1) : `-${text}`;
  const before = fresh && text !== '-' ? '' : text;
  const next = before.replace(/^(-?)0$/, '$1') + key;
  return Math.abs(num(next)) > (field.max ?? MOST) ? text : next;
}

/** The numbers a row can take when they are few enough for a key each. */
const CHOICES_TO = 5;
export function choicesOf(field: PadField): readonly number[] | null {
  if (field.input === 'tick' || field.input === 'holder') return [0, 1];
  const { max = Infinity } = field;
  return max <= CHOICES_TO ? Array.from({ length: max + 1 }, (_, n) => n) : null;
}
