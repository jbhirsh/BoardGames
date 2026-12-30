// A live pad's game (data/pads.ts, LivePad): what each player has built, who holds each award and
// the dice rolled. Pure.
import type { LiveAward, LivePiece, LiveSpec } from '../data/pads';
import { must } from '../../shared/must.ts';

/** A player's pieces: how many of each, by the piece's id. */
export type Hand = Record<string, number>;

/** The box's player colours, in the order seats take them; the last two come with the 5–6 extension. */
export const COLORS = ['Red', 'Blue', 'Orange', 'White', 'Green', 'Brown'] as const;

/** The seats' colours with `seat` moved to the next one, whoever had it taking the old one. */
export function nextColor(colors: readonly number[], seat: number): number[] {
  const next = (must(colors[seat]) + 1) % COLORS.length;
  return colors.map((c, i) => {
    if (i === seat) return next;
    return c === next ? must(colors[seat]) : c;
  });
}

/** The colours with one more seat: the first nobody has. */
export const addColor = (colors: readonly number[]): number[] => [
  ...colors,
  COLORS.findIndex((_, i) => !colors.includes(i)),
];

export interface LiveGame {
  hands: Hand[];
  /** Who holds each award, by the award's id: the player's index. */
  held: Record<string, number>;
}

/** How many steps back Undo goes. */
export const PAST_MOST = 100;

/** The dice two six-sided dice make, and the ways in 36 each comes up. */
export const WAYS: Readonly<Record<number, number>> = {
  2: 1,
  3: 2,
  4: 3,
  5: 4,
  6: 5,
  7: 6,
  8: 5,
  9: 4,
  10: 3,
  11: 2,
  12: 1,
};
const ROLLS = Object.keys(WAYS).map(Number);

/** A new player's pieces: what the spec starts them with. */
const startHand = (spec: LiveSpec): Hand => Object.fromEntries(spec.pieces.map((p) => [p.id, p.start]));

export const newGame = (spec: LiveSpec, players: number): LiveGame => ({
  hands: Array.from({ length: players }, () => startHand(spec)),
  held: {},
});

export function liveTotal(spec: LiveSpec, game: LiveGame, player: number): number {
  const pieces = spec.pieces.reduce((sum, p) => sum + p.points * (must(game.hands[player])[p.id] ?? 0), 0);
  return spec.awards.reduce((sum, a) => sum + (game.held[a.id] === player ? a.points : 0), pieces);
}

const oneOf = (spec: LiveSpec, id: string) => must(spec.pieces.find((p) => p.id === id)).one;

/** Why the player can't add one more of `piece`, or null when they can. */
export function blocked(spec: LiveSpec, game: LiveGame, player: number, piece: LivePiece): string | null {
  const hand = must(game.hands[player]);
  if (must(hand[piece.id]) >= piece.max) return piece.gone;
  if (game.hands.reduce((sum, h) => sum + must(h[piece.id]), 0) >= (piece.shared ?? Infinity)) return piece.gone;
  // A piece that needs no other looks up '', which no hand holds, so neither test below is true.
  if ((hand[piece.from ?? ''] ?? Infinity) < 1) return `Needs a ${oneOf(spec, must(piece.from))}`;
  if ((hand[piece.on ?? ''] ?? Infinity) <= must(hand[piece.id])) return `Needs a ${oneOf(spec, must(piece.on))}`;
  return null;
}

/** Whether one of `piece` can be taken back: a city only where a settlement can return. */
export function canTakeBack(spec: LiveSpec, game: LiveGame, player: number, piece: LivePiece): boolean {
  const hand = must(game.hands[player]);
  if (must(hand[piece.id]) < 1) return false;
  if (spec.pieces.some((p) => p.on === piece.id && must(hand[p.id]) >= must(hand[piece.id]))) return false;
  return spec.pieces.every((p) => p.id !== piece.from || must(hand[p.id]) < p.max);
}

/** The game with one of `piece` added (`by` 1) or taken back (-1), its `from` piece moving the other way. */
export function step(game: LiveGame, player: number, piece: LivePiece, by: 1 | -1): LiveGame {
  return {
    ...game,
    hands: game.hands.map((hand, i) =>
      i === player
        ? {
            ...hand,
            [piece.id]: must(hand[piece.id]) + by,
            ...(piece.from === undefined ? {} : { [piece.from]: must(hand[piece.from]) - by }),
          }
        : hand,
    ),
  };
}

/** The game with `award` given to the player, or dropped where they hold it. */
export function toggle(game: LiveGame, player: number, award: LiveAward): LiveGame {
  const held = { ...game.held };
  if (held[award.id] === player) Reflect.deleteProperty(held, award.id);
  else held[award.id] = player;
  return { ...game, held };
}

/** The first player at the target, or -1. */
export const liveWinner = (spec: LiveSpec, game: LiveGame): number =>
  game.hands.findIndex((_, i) => liveTotal(spec, game, i) >= spec.target);

/** What a player's points are made of: "3 settlements, 2 cities, Road". */
export function madeOf(spec: LiveSpec, game: LiveGame, player: number): string {
  const pieces = spec.pieces.flatMap((p) => {
    const n = must(game.hands[player])[p.id];
    return n ? [`${n} ${n === 1 ? p.one : p.many}`] : [];
  });
  return [...pieces, ...spec.awards.filter((a) => game.held[a.id] === player).map((a) => a.short)].join(', ');
}

/** How many times each roll came up, and how many the odds expect, in the rolls' order. */
export function rollCounts(rolls: readonly number[]): { roll: number; count: number; expected: number }[] {
  return ROLLS.map((roll) => ({
    roll,
    count: rolls.filter((r) => r === roll).length,
    expected: (rolls.length * must(WAYS[roll])) / 36,
  }));
}

/** How many of the latest rolls were the same number as the last. */
function streak(rolls: readonly number[]): number {
  let run = 0;
  // Past the first roll there is nothing, which no roll equals.
  while (rolls[rolls.length - 1 - run] === rolls[rolls.length - 1]) run++;
  return run;
}

const TIMES = ['twice in a row', 'three in a row', 'four in a row'];

/** What the dice log says of the rolls so far, the most telling thing first. */
export function diceTalk(rolls: readonly number[]): { line: string; sub: string } {
  const last = rolls[rolls.length - 1];
  if (last === undefined) return { line: 'Fresh dice, no grudges yet', sub: 'Tap the number each time someone rolls.' };
  const run = streak(rolls);
  if (run >= 2) {
    return {
      line: `${last} is on a streak: ${TIMES[run - 2] ?? `${run} in a row`}`,
      sub: last === 7 ? 'The robber would like a sit-down.' : 'Whoever settled there is being very normal about it.',
    };
  }
  if (last === 7) return { line: 'Seven! The robber is on the move', sub: 'More than 7 cards in hand? Discard half.' };
  const counts = rollCounts(rolls);
  const missing = [6, 8, 5, 9].find((n) => rolls.length >= 12 && !rolls.includes(n));
  if (missing !== undefined)
    return { line: `Has anyone seen a ${missing}?`, sub: `${rolls.length} rolls and not one yet.` };
  const hot = must([...counts].sort((a, b) => b.count - b.expected - (a.count - a.expected))[0]);
  if (hot.count - hot.expected >= 2) {
    return {
      line: `${hot.roll} is running hot`,
      sub: `Rolled ${hot.count} times. The odds say about ${Math.max(1, Math.round(hot.expected))}.`,
    };
  }
  return { line: 'The dice are behaving', sub: 'Suspiciously close to the odds.' };
}

/** The number rolled most and how often, or null before any roll. */
export function topRoll(rolls: readonly number[]): { roll: number; count: number } | null {
  if (rolls.length === 0) return null;
  return must([...rollCounts(rolls)].sort((a, b) => b.count - a.count)[0]);
}

/** What a saved game holds, as the pad writes it. */
export interface LiveSave {
  names: string[];
  /** Each seat's colour, as an index into COLORS. */
  colors: number[];
  game: LiveGame;
  rolls: number[];
  started: boolean;
}

/** What a saved game must be to be read back, or null. */
export function readLiveSave(spec: LiveSpec, v: unknown): LiveSave | null {
  const { names, colors, game, rolls, started } = (v ?? {}) as Record<string, unknown>;
  const { hands, held } = (game ?? {}) as Record<string, unknown>;
  const count = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
  const hand = (h: unknown) => spec.pieces.every((p) => count((h as Hand | null)?.[p.id]));
  if (
    !Array.isArray(names) ||
    names.length < spec.seats.min ||
    names.length > spec.seats.max ||
    !names.every((n: unknown): n is string => typeof n === 'string') ||
    !Array.isArray(colors) ||
    colors.length !== names.length ||
    new Set(colors).size !== colors.length ||
    !colors.every((c: unknown): c is number => count(c) && c < COLORS.length) ||
    !Array.isArray(hands) ||
    hands.length !== names.length ||
    !hands.every(hand) ||
    !held ||
    !Object.values(held).every((p: unknown) => count(p) && p < names.length) ||
    !Array.isArray(rolls) ||
    !rolls.every((r: unknown): r is number => ROLLS.includes(r as number)) ||
    typeof started !== 'boolean'
  )
    return null;
  return {
    names,
    colors,
    game: { hands: hands as Hand[], held: held as Record<string, number> },
    rolls,
    started,
  };
}
