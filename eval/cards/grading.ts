// The cards eval's games and what each must come out as (#517): the calculator
// and the scoring rules Generate (api/_lib/cardDraft.ts) drafts for ten games
// whose score pad the site already has, held to what that pad says. The checks
// are exact (no judge): a type, a target, a direction, a number of rounds, a
// target for each count, a counter, the categories, the kinds of point.
// The rulebooks are the preview database's, as the other evals read them.

/** What a game's drafted calculator must hold; a field left out is not checked. */
export interface Expect {
  type: 'scoreboard' | 'teams' | 'categories' | 'hands';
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

/** A game asked about: its row's words, the rulebook it is drafted from and the part it is. */
export interface CardsGame {
  /** The game's id, and its part ('' for the game). */
  id: string;
  part: string;
  name: string;
  players: string;
  /** The rulebook's key in `rulebook_text`. */
  key: string;
  expect: Expect;
}

export const CARDS_GAMES: CardsGame[] = [
  {
    id: 'uno',
    part: '',
    name: 'Uno',
    players: '2–10',
    key: 'uno',
    expect: { type: 'scoreboard', target: 500, direction: 'high' },
  },
  {
    id: 'love-letter',
    part: '',
    name: 'Love Letter',
    players: '2–6',
    key: 'love-letter',
    expect: {
      type: 'scoreboard',
      targetByCount: [
        [2, 6],
        [3, 5],
        [4, 4],
        [5, 3],
        [6, 3],
      ],
    },
  },
  {
    id: 'card-deck',
    part: 'euchre',
    name: 'Euchre',
    players: '4',
    key: 'card-deck.euchre',
    expect: { type: 'hands', target: 10, direction: 'high' },
  },
  {
    id: 'card-deck',
    part: 'spades',
    name: 'Spades',
    players: '4',
    key: 'card-deck.spades',
    expect: { type: 'hands', target: 500, direction: 'high', counter: { at: 10, points: -100 } },
  },
  {
    id: 'card-deck',
    part: 'hearts',
    name: 'Hearts',
    players: '3–6',
    key: 'card-deck.hearts',
    expect: { type: 'scoreboard', target: 100, direction: 'low' },
  },
  {
    id: 'card-deck',
    part: 'golf',
    name: 'Golf',
    players: '2–6',
    key: 'card-deck.golf',
    expect: { type: 'scoreboard', rounds: 9, direction: 'low' },
  },
  { id: 'taboo', part: '', name: 'Taboo', players: '4–10', key: 'taboo', expect: { type: 'teams', kinds: 2 } },
  {
    id: 'poetry-for-neanderthals',
    part: '',
    name: 'Poetry for Neanderthals',
    players: '2+',
    key: 'poetry-for-neanderthals',
    expect: { type: 'teams', kinds: 2 },
  },
  {
    id: 'caroling-charades',
    part: '',
    name: 'Caroling Charades',
    players: '2–8',
    key: 'caroling-charades',
    expect: { type: 'teams' },
  },
  {
    id: 'analyze-me',
    part: '',
    name: 'Analyze Me',
    players: '3–10',
    key: 'analyze-me',
    expect: { type: 'categories', categories: 4 },
  },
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
  return [...lines, '', `${right} of ${results.length} games came out as their pad has them.`].join('\n');
}
