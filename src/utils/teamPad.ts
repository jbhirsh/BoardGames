// TeamPad's pure scoring: TeamGameRules values turns and routes points; a game logs turns of
// counts.
import type { Band, TeamGameRules } from '../data/scoreCalculators';
import { must } from '../../shared/must.ts';

/** Most turns each a table can set, and the most of one kind in a turn. */
export const MAX_TURNS = 9;
export const MAX_COUNT = 99;

/** The game in progress: the setup, the turns played and the turn being entered. */
export interface TeamSave {
  /** The two teams' names, or the two players'; empty until typed (the pad shows Team 1, Team 2). */
  names: [string, string];
  /** Poetry's two-player way: one slate for both players. */
  two: boolean;
  /** Turns each: a team's, or (two players) each player's as Poet. */
  turns: number;
  /** Each finished turn, a count for each kind of point; team 1 plays the first, team 2 the next. */
  log: number[][];
  /** The turn being entered now. */
  draft: number[];
  /** A game in rounds (`phases`): how many turns had been logged as each finished round ended. */
  ends?: number[];
}

/** The kinds a game's pad counts: Poetry's two-player way has its own. */
export const kindsFor = (rules: TeamGameRules, two: boolean) =>
  two && rules.twoPlayer ? rules.twoPlayer.kinds : rules.kinds;

/** A turn's points to the playing and other teams (a skip's minus is own). */
export function turnPoints(
  rules: TeamGameRules,
  two: boolean,
  counts: readonly number[],
): { own: number; other: number } {
  let own = 0;
  let other = 0;
  kindsFor(rules, two).forEach((kind, i) => {
    const n = counts[i] ?? 0;
    if (kind.to === 'other') other += n * kind.points;
    else own += (kind.to === 'minus' ? -1 : 1) * n * kind.points;
  });
  return { own, other };
}

export interface TeamStanding {
  /** Each side's score: the teams', or the two players' own turns (their sum is `total`). */
  scores: [number, number];
  /** Two players' one slate: both scores added; a team game's winner's own, for Poetry's rating. */
  total: number;
  /** Who plays the turn being entered: 0 or 1. */
  turn: 0 | 1;
  /** The round it is in (from 1), counting an extra round after a tie. */
  round: number;
  /** The rounds the game runs to, or more once a tie is played on. Null to a target. */
  rounds: number | null;
  /** A tie is being played off. */
  tieBreak: boolean;
  over: boolean;
  /** The team ahead at the end: 0, 1, or -1 (not over, or two players). */
  winner: 0 | 1 | -1;
}

/**
 * Where the game stands after `log`, with `draft` not yet in it.
 * Teams play set turns, to a `target`, or rounds of which `ended` are done.
 * A tie goes on.
 */
export function teamStanding(
  rules: TeamGameRules,
  two: boolean,
  turns: number,
  log: readonly number[][],
  ended = 0,
): TeamStanding {
  const target = two ? undefined : rules.target;
  const { scores, level } = tally(rules, two, log, target);
  const total = two ? scores[0] + scores[1] : Math.max(...scores);
  const phases = rules.phases?.length;
  const over =
    phases === undefined
      ? isOver(two, turns, log.length, { scores, total, target, level })
      : ended >= phases && scores[0] !== scores[1];
  const winner = over && !two ? (scores[0] > scores[1] ? 0 : 1) : -1;
  const round = phases === undefined ? Math.floor(log.length / 2) + 1 : ended + 1;
  const set = phases ?? turns;
  return {
    scores,
    total,
    turn: (log.length % 2) as 0 | 1,
    round,
    rounds: target === undefined ? Math.max(set, round) : null,
    tieBreak: target === undefined ? round > set : level !== null,
    over,
    winner,
  };
}

/** The scores after `log`, and the turns played when the two first stood level at or past the target. */
function tally(rules: TeamGameRules, two: boolean, log: readonly number[][], target: number | undefined) {
  const scores: [number, number] = [0, two ? 0 : (rules.secondStart ?? 0)];
  let level: number | null = null;
  for (const [i, counts] of log.entries()) {
    const side = i % 2;
    const { own, other } = turnPoints(rules, two, counts);
    scores[side] = must(scores[side]) + own;
    if (!two) scores[1 - side] = must(scores[1 - side]) + other;
    if (target !== undefined && level === null && scores[0] === scores[1] && scores[0] >= target) level = i + 1;
  }
  return { scores, level };
}

/**
 * Two players are done after their turns. Teams play equal turns, and a tie after them is one more
 * turn each. To a target, only that tie-break needs equal turns.
 */
function isOver(
  two: boolean,
  turns: number,
  played: number,
  at: { scores: [number, number]; total: number; target: number | undefined; level: number | null },
): boolean {
  const { scores, total, target, level } = at;
  if (two) return played >= 2 * turns;
  const unlevel = scores[0] !== scores[1];
  if (target === undefined) return played % 2 === 0 && played >= 2 * turns && unlevel;
  return unlevel && total >= target && (level === null || (played - level) % 2 === 0);
}

/** Whose turn a team score pad says it is (from 1), and the names it shows. */
export interface PadTurn {
  team: number;
  names: readonly [string, string];
}

/** The two sides' names: as typed, else Team 1 and Team 2 (two players: Player). */
export function sideNames({ two, names }: Pick<TeamSave, 'two' | 'names'>): [string, string] {
  const base = two ? 'Player' : 'Team';
  return [names[0].trim() || `${base} 1`, names[1].trim() || `${base} 2`];
}

/** The team games whose pads were once written in code (#575), saved under the card's own key. */
const WAS_IN_CODE: ReadonlySet<string> = new Set([
  'taboo',
  'poetry-for-neanderthals',
  'caroling-charades',
  'analyze-me',
]);

/** Where a game's team or category pad keeps its game, when not under its slug. */
export const padSaveName = (slug: string): string | undefined => (WAS_IN_CODE.has(slug) ? `card:${slug}` : undefined);

/** The turn a saved game is on; null once it is over. */
export function savedTurn(rules: TeamGameRules, save: TeamSave): PadTurn | null {
  const { over, turn } = teamStanding(rules, save.two, save.turns, save.log, save.ends?.length);
  return over ? null : { team: turn + 1, names: sideNames(save) };
}

/** The rating for a total: the highest band it reaches. */
export function bandFor(bands: readonly Band[], total: number): string {
  let name = must(bands[0]).name;
  for (const band of bands) if (total >= band.from) name = band.name;
  return name;
}

/** An empty turn for `kinds`. */
export const emptyTurn = (rules: TeamGameRules, two: boolean): number[] => kindsFor(rules, two).map(() => 0);

/** A new game: nothing set up yet. */
export const freshSave = (rules: TeamGameRules): TeamSave => ({
  names: ['', ''],
  two: false,
  turns: rules.turns,
  log: [],
  draft: emptyTurn(rules, false),
});

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_COUNT;

/** What a saved game must be to be read back: the shape the pad writes, or null. */
export function readTeamSave(rules: TeamGameRules, v: unknown): TeamSave | null {
  if (typeof v !== 'object' || v === null) return null;
  const { names, two, turns, log, draft } = v as Record<string, unknown>;
  const pair: unknown = names;
  if (!Array.isArray(pair) || pair.length !== 2) return null;
  const [first, second] = pair as unknown[];
  if (typeof first !== 'string' || typeof second !== 'string') return null;
  if (typeof two !== 'boolean' || (two && !rules.twoPlayer)) return null;
  if (typeof turns !== 'number' || !Number.isInteger(turns) || turns < 1 || turns > MAX_TURNS) return null;
  const width = kindsFor(rules, two).length;
  const isTurn = (t: unknown): t is number[] => Array.isArray(t) && t.length === width && t.every(isCount);
  if (!Array.isArray(log) || !log.every(isTurn) || !isTurn(draft)) return null;
  const before = log;
  const ends = rules.phases && readEnds((v as Record<string, unknown>).ends, before.length);
  return { names: [first, second], two, turns, log: before, draft, ...(ends && { ends }) };
}

/** The saved ends of rounds: turn counts, each past the one before and none past the log. Else none. */
function readEnds(v: unknown, played: number): number[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const ends = v as unknown[];
  let last = 0;
  for (const n of ends) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n <= last || n > played) return undefined;
    last = n;
  }
  return ends as number[];
}
