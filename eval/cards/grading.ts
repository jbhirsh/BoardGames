// The cards eval's games and what each must come out as (#517): the calculator and the scoring rules Generate
// (api/_lib/cardDraft.ts) drafts from a short made-up rulebook (rulebooks.ts), and for one game the setup card,
// whose sentence cut by a page break must be cited across both pages (#594). The games are the fewest that reach
// each calculator type and each thing a calculator holds. The checks are exact (no judge).

import { FOUR_JARS, FULL_PLATE, LANTERN_WALK, MUD_STOMP, SHOUT_IT_OUT, TIDE_TRICKS } from './rulebooks.ts';

/** What a game's drafted calculator must hold; a field left out is not checked. */
export interface Expect {
  type: 'scoreboard' | 'sheet' | 'teams' | 'categories' | 'hands';
  target?: number;
  direction?: 'high' | 'low';
  rounds?: number;
  /** The target for each player count, as [players, target] pairs. */
  targetByCount?: [number, number][];
  /** At least this many kinds of point. */
  kinds?: number;
  categories?: number;
  /** A counter of the hands: when it reaches `at` it gives `points`. */
  counter?: { at: number; points: number };
}

/** What a game's drafted setup card must hold. */
export interface ExpectSetup {
  counts: number[];
  /** The first of the two pages a page break cuts a setup sentence across. */
  cutAfter: number;
}

/** A game asked about: its name and players line, its rulebook and what its cards must come out as. */
export interface CardsGame {
  name: string;
  players: string;
  book: string;
  expect: Expect;
  /** Set for a game whose setup card is drafted too. */
  setup?: ExpectSetup;
}

export const CARDS_GAMES: CardsGame[] = [
  {
    name: 'Lantern Walk',
    players: '2–4',
    book: LANTERN_WALK,
    expect: {
      type: 'scoreboard',
      targetByCount: [
        [2, 40],
        [3, 35],
        [4, 30],
      ],
    },
    setup: { counts: [2, 3, 4], cutAfter: 2 },
  },
  { name: 'Mud Stomp', players: '2–6', book: MUD_STOMP, expect: { type: 'scoreboard', rounds: 7, direction: 'low' } },
  {
    name: 'Tide Tricks',
    players: '4',
    book: TIDE_TRICKS,
    expect: { type: 'hands', target: 300, direction: 'high', counter: { at: 5, points: -50 } },
  },
  { name: 'Shout It Out', players: '4+', book: SHOUT_IT_OUT, expect: { type: 'teams', kinds: 2 } },
  { name: 'Four Jars', players: '2–5', book: FOUR_JARS, expect: { type: 'sheet', categories: 4 } },
  { name: 'Full Plate', players: '3–8', book: FULL_PLATE, expect: { type: 'categories', categories: 4 } },
];

/** A drafted calculator as far as the checks read it (any type's fields, each optional). */
export interface Drafted {
  type?: string;
  target?: number | null;
  direction?: string;
  rounds?: number | null;
  targetByCount?: { players: number; target: number }[] | null;
  kinds?: unknown[];
  categories?: unknown[];
  counters?: { at: number; points: number }[];
}

/** What is wrong with a drafted calculator against what it must be; empty when it is right. */
export function problemsOf(card: Drafted | null, expect: Expect): string[] {
  if (card === null) return ['no calculator was drafted'];
  const problems: string[] = [];
  if (card.type !== expect.type) return [`it is a ${card.type ?? 'card with no type'}, not a ${expect.type}`];
  const same = (what: string, got: unknown, want: unknown) => {
    if (want !== undefined && got !== want) problems.push(`${what} is ${String(got)}, not ${String(want)}`);
  };
  same('the target', card.target, expect.target);
  same('the direction', card.direction, expect.direction);
  same('the rounds', card.rounds, expect.rounds);
  if (expect.targetByCount) {
    const got = (card.targetByCount ?? []).map((t) => `${t.players}:${t.target}`).join(' ');
    const want = expect.targetByCount.map(([p, t]) => `${p}:${t}`).join(' ');
    if (got !== want) problems.push(`the targets by count are "${got}", not "${want}"`);
  }
  if (expect.kinds !== undefined && (card.kinds?.length ?? 0) < expect.kinds)
    problems.push(`it has ${card.kinds?.length ?? 0} kinds of point, fewer than ${expect.kinds}`);
  same('the categories', card.categories?.length, expect.categories);
  if (expect.counter && !card.counters?.some((c) => c.at === expect.counter?.at && c.points === expect.counter.points))
    problems.push(`it has no counter at ${expect.counter.at} giving ${expect.counter.points}`);
  return problems;
}

/** A drafted setup card as far as the checks read it. */
export interface DraftedSetup {
  counts?: number[];
  lines?: { counts?: number[] | null; starts?: boolean; sources?: { page: number; endPage?: number }[] }[];
}

/** What is wrong with a drafted setup card against what it must be; empty when it is right. */
export function setupProblemsOf(card: DraftedSetup | null, expect: ExpectSetup): string[] {
  if (card === null) return ['no setup card was drafted'];
  const lines = card.lines ?? [];
  const problems: string[] = [];
  if (card.counts?.join() !== expect.counts.join())
    problems.push(`the player counts are "${card.counts?.join(' ') ?? ''}", not "${expect.counts.join(' ')}"`);
  if (!lines.some((l) => l.counts)) problems.push('no step is for some player counts only');
  if (!lines.some((l) => l.starts)) problems.push('no step says who goes first');
  const cut = (x: { page: number; endPage?: number }) =>
    x.page === expect.cutAfter && x.endPage === expect.cutAfter + 1;
  if (!lines.some((l) => l.sources?.some(cut)))
    problems.push(`no step cites pages ${expect.cutAfter} and ${expect.cutAfter + 1} together`);
  return problems;
}

/** One game's result: how long it took, what it drafted and what was wrong, or the error that stopped it. */
export interface CardsResult {
  game: string;
  ms: number;
  problems: string[];
  error: string | null;
}

/** Whether every game was answered and came out right. */
export const allRight = (results: readonly CardsResult[]): boolean =>
  results.every((r) => r.error === null && r.problems.length === 0);

/** The scorecard: a line for each game, then the total. */
export function formatScorecard(results: readonly CardsResult[]): string {
  const lines = results.map((r) => {
    const ok = r.error === null && r.problems.length === 0;
    const note = r.error ?? r.problems.join('; ');
    return `${ok ? 'PASS' : 'FAIL'}  ${r.game.padEnd(28)} ${String(r.ms).padStart(6)} ms${note ? `  ${note}` : ''}`;
  });
  const right = results.filter((r) => r.error === null && r.problems.length === 0).length;
  return [...lines, '', `${right} of ${results.length} games came out as their rulebooks have them.`].join('\n');
}
