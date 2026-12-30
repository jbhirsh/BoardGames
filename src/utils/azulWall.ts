// Azul scored round by round (AzulPad), from its rulebook: tiles and links (pp. 4-5), the floor
// line (p. 5) and the end (p. 6). A round is kept as one short text in a player's saved values.
import type { PadValues } from './pad';
import { must } from '../../shared/must.ts';

/** The wall's rows, its columns, and how many of its colors. */
const LINES = [0, 1, 2, 3, 4] as const;

/** What each space of the floor line costs, left to right. */
export const FLOOR = [1, 1, 2, 2, 2, 3, 3] as const;

const COLORS = ['blue', 'yellow', 'red', 'black', 'white'] as const;
export type TileColor = (typeof COLORS)[number];

/** The colored side's wall: each row starts one color later than the row above. */
export const WALL: readonly (readonly TileColor[])[] = LINES.map((row) =>
  LINES.map((col) => must(COLORS[(col - row + LINES.length) % LINES.length])),
);

/** One player's round, as tapped. */
export interface AzulRound {
  /** The column of the tile placed in each row, or null. */
  tiles: readonly (number | null)[];
  /** How many floor spaces are filled. */
  floor: number;
  /** Next or Done was tapped: tiles alone don't finish a round. */
  played: boolean;
}

export const EMPTY_ROUND: AzulRound = { tiles: LINES.map(() => null), floor: 0, played: false };

/** Which spaces of a wall are filled, by row then column. */
export type AzulWall = readonly (readonly boolean[])[];

const EMPTY_WALL: AzulWall = LINES.map(() => LINES.map(() => false));

export interface ScoredRound {
  /** Each row's new tile: its line across and down, 0 where that way links nothing. */
  rows: readonly ({ across: number; down: number; points: number } | null)[];
  /** What the floor line cost. */
  floor: number;
  /** How far the score moved. */
  points: number;
  /** The score stopped at 0, so some of the floor line cost nothing. */
  stopped: boolean;
  /** The wall before this round, and after it. */
  before: AzulWall;
  after: AzulWall;
  /** The score after it. */
  total: number;
}

/** How many tiles are in a row through a space, one way across and back. 0 for the tile alone. */
function line(wall: AzulWall, row: number, col: number, down: number, across: number): number {
  let tiles = 1;
  for (const way of [1, -1]) for (let n = way; wall[row + n * down]?.[col + n * across]; n += way) tiles += 1;
  return tiles > 1 ? tiles : 0;
}

/** Each round's score, in turn. A space an earlier round already fills is skipped. */
export function scoreRounds(rounds: readonly AzulRound[]): ScoredRound[] {
  let before = EMPTY_WALL;
  let total = 0;
  return rounds.map(({ tiles, floor: spaces }) => {
    const after = before.map((r) => [...r]);
    // From the top down, as a tile counts the ones placed above it.
    const rows = tiles.map((col, row) => {
      if (col === null || must(before[row])[col]) return null;
      must(after[row])[col] = true;
      const across = line(after, row, col, 0, 1);
      const down = line(after, row, col, 1, 0);
      return { across, down, points: across + down || 1 };
    });
    const floor = FLOOR.slice(0, spaces).reduce((sum, cost) => sum + cost, 0);
    const reached = rows.reduce((sum, r) => sum + (r?.points ?? 0), total) - floor;
    const points = Math.max(0, reached) - total;
    const scored = { rows, floor, points, stopped: reached < 0, before, after, total: total + points };
    ({ after: before, total } = scored);
    return scored;
  });
}

/** How many rows, columns and colors a wall has complete. */
export const fullLines = (wall: AzulWall) => ({
  rows: LINES.filter((row) => LINES.every((col) => must(wall[row])[col])).length,
  columns: LINES.filter((col) => LINES.every((row) => must(wall[row])[col])).length,
  colors: COLORS.filter((color) => LINES.every((row) => must(wall[row])[must(WALL[row]).indexOf(color)])).length,
});

/** What each complete line is worth at the end. */
export const BONUSES = { rows: 2, columns: 7, colors: 10 } as const;

/** Where a player's round is kept in their saved values. */
export const roundId = (round: number) => `round${round + 1}`;

/** A round as saved: each row's column, then the floor spaces, then "!" once played. "3,3,-,1,2|0!" */
export const roundText = ({ tiles, floor, played }: AzulRound) =>
  `${tiles.map((col) => col ?? '-').join(',')}|${floor}${played ? '!' : ''}`;

const ROUND = /^([0-4-](?:,[0-4-]){4})\|([0-7])(!?)$/;

/** A player's rounds as saved, up to the first one missing or unreadable. */
export function readRounds(values: PadValues): AzulRound[] {
  const rounds: AzulRound[] = [];
  for (;;) {
    const saved = ROUND.exec(values[roundId(rounds.length)] ?? '');
    if (!saved) return rounds;
    const [, tiles = '', floor, played] = saved;
    rounds.push({
      tiles: tiles.split(',').map((col) => (col === '-' ? null : Number(col))),
      floor: Number(floor),
      played: played === '!',
    });
  }
}
