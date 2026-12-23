/**
 * A game's cards stored in the database (#517, game_cards): the JSON each part
 * holds, its readers and the adapters into what the page already draws.
 * Generate (api/_lib/cardDraft.ts, whose shapes these are) drafts them from the
 * rulebook, the owner approves each part on its own, and the games answer
 * carries the approved ones (GamesProvider), so they work offline. Setup cards
 * are only these, and so are score pads but the few written in code
 * (scoreCalculators.ts).
 *
 * Three parts, one row each (`kind`); `body` is one of:
 *
 *   setup      SetupCardJson: the steps, each for the player counts and the
 *              level (new or experienced) it holds for.
 *   scoring    ScoringJson: the Scoring Rules lines, each with its page.
 *   calculator CalculatorJson: the Score Calculator's type and what the
 *              rulebook sets for it (target, rounds, categories, ...).
 *
 * Every line cites its `sources`, up to six: the rulebook (`book`, 1 the card's own, then the
 * ones it builds on: rulebooks' cardBooks), the `page` and the `quote`, which the server
 * checked word for word against that page before storing it. In a scoring
 * rule is plain words (blue marks only what changes with the player picker), and in a setup step a number that changes
 * with the count is `{ n }` and the link to the first-player picker `{ pick }`. Every reader returns null for JSON that isn't the
 * part's shape (stored data is read as data from outside), and the page then
 * shows nothing of that part.
 */
import { withPickFirst } from './setupLines';
import type { RuleLine, TeamGameRules } from './scoreCalculators';
import type { Cite, Cites, SetupCard, SetupLine, SetupText } from './setupTypes';

export const CARD_KINDS = ['setup', 'scoring', 'calculator', 'howto'] as const;

/**
 * The bounds a stored card is read within. The API keeps its own copy
 * (api/_lib/cardDraft.ts's CARD_BOUNDS: `api` and `src` can't import each
 * other) and verifies a draft and a save against it, so what the server
 * stores is what these readers accept; a test holds the two equal.
 */
export const CARD_BOUNDS = {
  /** The largest whole number any field holds. */
  intMax: 100000,
  /** A fixed number of rounds is at least one. */
  roundsMin: 1,
  /** A turn lasts at least a second. */
  turnSecondsMin: 1,
  /** A rate's count: at least one makes its points. */
  rateCountMin: 1,
  /** A rate's points may be negative (-1 for each unused item). */
  ratePointsMin: -100000,
  /** The longest `{ n }` a setup line holds, in characters. */
  tokenMax: 20,
  /** The most segments (text and `{ n }`) a setup line holds. */
  segmentsMax: 60,
  /** The most player counts a card lists, and the greatest count. */
  countsMax: 30,
} as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** Where in the rulebook a line comes from: the book (1 is the game's own), the page and the rulebook's own words. */
export interface Source {
  book: number;
  page: number;
  /** Set only for a quote cut by a page break (#594): the page after `page`, where it ends. */
  endPage?: number;
  quote: string;
}

/** The most sources one line or calculator cites (api/_lib/cardSources.ts says the same). */
const SOURCES_MAX = 6;

/**
 * Where a card line comes from: up to six rulebook sources (#594), each its book, page and words, or none for a
 * line the owner wrote or added herself (#517's edit mode), which has no rulebook evidence and so shows no page
 * chip and no quote.
 */
interface Cited {
  sources: Source[];
}

interface SetupLineJson extends Cited {
  id: string;
  /** Plain words, `{ n }` for a number that changes with the count, and `{ pick }`, whose words are the link to the game's first-player picker (never drafted; the owner adds it). */
  text: (string | { n: string } | { pick: string })[];
  /** The player counts the line is for; null for every count. */
  counts: number[] | null;
  /** New players or Experienced only; null for both. */
  level: 'new' | 'experienced' | null;
  /** The line that names who starts, as the rulebook says (none when it doesn't), drawn with its page chip. */
  starts: boolean;
}

export interface SetupCardJson {
  /** Every count the card has lines for. */
  counts: number[];
  /** Some line is for one level only: the card has a New players / Experienced choice. */
  levels: boolean;
  lines: SetupLineJson[];
  /** The game has no first player, so the card adds no step that picks one. */
  nobodyStarts?: boolean;
}

interface ScoringRuleJson extends Cited {
  id: string;
  /** `**4**` draws the 4 blue, in a rule that has `counts`. */
  text: string;
  /** The player counts the rule is for; null for every count. */
  counts: number[] | null;
  /** How the game ends by this line: the players win, lose, or it just ends; null for a rule that is not an ending. */
  outcome?: Outcome | null;
  /** Before `outcome`: the one line that said when the game ends. Read as a neutral ending. */
  end?: boolean;
}

type Outcome = 'win' | 'lose' | 'neither';

/** The sections of a How to play card, in the order they show, with the title each has. */
export const HOWTO_SECTIONS = [
  { key: 'goal', title: 'Goal' },
  { key: 'turn', title: 'A turn' },
  { key: 'forget', title: 'Don\u2019t forget' },
  { key: 'first', title: 'First game' },
] as const;
type HowtoSection = (typeof HOWTO_SECTIONS)[number]['key'];

interface HowtoLineJson extends Cited {
  id: string;
  section: HowtoSection;
  /** `**4**` draws the 4 blue, in a line that has `counts`. */
  text: string;
  /** The player counts the line is for; null for every count. */
  counts: number[] | null;
  /** New players or Experienced only; null for both. */
  level: 'new' | 'experienced' | null;
  /**
   * The phase of a round a turn line is in, as the rulebook names it ("Upkeep", "Mythos"), which the card
   * heads it with; null, or missing in a card drafted before phases, for a line in none.
   */
  phase?: string | null;
}

/** The How to play card: its lines, in the order of the sections. */
export interface HowtoJson {
  lines: HowtoLineJson[];
}

export interface ScoringJson {
  rules: ScoringRuleJson[];
}

/** A box of a score sheet: a rate (`count` of it make `points`, so the points box is worked out and locked) or typed points. */
export interface SheetCategoryJson {
  sources: Source[];
  id: string;
  label: string;
  rate: { count: number; points: number } | null;
  /** A box one player holds at a time (Longest Road): the points it gives its holder; null for a box typed or counted. */
  held: number | null;
}

/** One kind of point a team's turn can bring (Taboo's "guessed", Poetry's "NO!"), with a stepper on the pad. */
export interface PointKindJson extends Cited {
  id: string;
  label: string;
  /** What one is worth, in words, under the label. */
  note: string;
  points: number;
  /** To the team playing, to the other team, or off the slate (a skipped card, two players). */
  to: 'self' | 'other' | 'minus';
}

/** What a team's total is called, from `from` up. */
interface BandJson {
  from: number;
  name: string;
}

/** An input of a hand: a pick (a side), a number or a tick, once for the hand or for each seat. */
interface HandInputJson {
  id: string;
  kind: 'pick' | 'number' | 'tick';
  label: string;
  per: 'hand' | 'seat';
  min: number;
  max: number;
  /** What the input adds to over a whole hand (Spades' 13 tricks); the pad warns when it doesn't. */
  total?: number;
  /** Drawn as a button for each number from `min` to `max` (Euchre's tricks). */
  buttons?: boolean;
}

/**
 * A number in a hand's rules: a constant, an input (`in`, of the seat or the hand it is for), the sum of an input over
 * the seats of the side the rule is for (`sum`, only the seats where every `where` holds), or arithmetic on those.
 */
export type HandValue =
  | number
  | { in: string }
  | { sum: string; where?: HandCondition[] }
  | { op: '+' | '-' | '*'; a: HandValue; b: HandValue };

/** `a` compared with `b`: `tick` inputs are 1 when ticked, a `pick` input is the side picked (0 or 1). */
export interface HandCondition {
  a: HandValue;
  cmp: '<' | '<=' | '=' | '>=' | '>';
  b: HandValue;
}

/** Who a rule's points go to: the seat or side it is for, the side picked in an input, or everyone but that. */
export type HandTo = 'self' | { pick: string } | { otherThan: string } | 'other';

/** A scoring rule of a hand: the first of its `for` group whose conditions all hold scores for that seat, side or hand. */
export interface HandRuleJson extends Cited {
  id: string;
  for: 'hand' | 'seat' | 'side';
  when: HandCondition[];
  give: { to: HandTo; points: HandValue }[];
  /** A counter the rule adds to, for the side the rule scored for. */
  counters: { id: string; add: HandValue }[];
}

/** A running count beside the score: when it reaches `at` it drops by that and gives `points` (negative for a penalty). */
interface HandCounterJson {
  id: string;
  label: string;
  at: number;
  points: number;
}

/** What a scoreboard may call a round (api/_lib/storedCard.ts says the same). */
const ROUND_NAMES = ['Round', 'Hand', 'Hole'] as const;

export type CalculatorJson =
  | {
      type: 'scoreboard';
      /** The score that ends the game (or wins it); null for none. */
      target: number | null;
      /** The target for each player count (Love Letter's 6, 5, 4, 3), which wins over `target` for a count it lists; null for none. */
      targetByCount: { players: number; target: number }[] | null;
      /** A fixed number of rounds; null for none. */
      rounds: number | null;
      /** high: the highest total wins; low: the lowest. */
      direction: 'high' | 'low';
      start: number;
      negatives: boolean;
      /** Drawn as that many icons, one a point, rather than as a number (Love Letter's hearts); null for numbers. */
      tokens: 'heart' | null;
      /** What one is called (Hearts' "Hand", Golf's "Hole"); a round when missing. */
      roundName?: (typeof ROUND_NAMES)[number];
      /** A round asks who went out, and that player scores what the others are left holding. */
      wentOut?: boolean;
      /** The points a hand holds, warned about when a round doesn't add to it; with `moon`, one player can take them all. */
      handTotal?: { points: number; moon: boolean };
      sources: Source[];
    }
  | { type: 'sheet'; direction: 'high' | 'low'; categories: SheetCategoryJson[] }
  | {
      type: 'teams';
      target: number | null;
      turnSeconds: number | null;
      /** What is counted: points, or cards. */
      unit: 'points' | 'cards';
      /** Each team's turns to start with, and what they are called. */
      turns: number;
      turnsLabel: string;
      kinds: PointKindJson[];
      /** The two teams' own names (Poetry's Glad and Mad); null for Team 1 and Team 2. */
      names: [string, string] | null;
      bands: BandJson[] | null;
      /** A way to play with two players (one team on one slate): its own kinds, turns label and ratings. */
      twoPlayer: { kinds: PointKindJson[]; turnsLabel: string; bands: BandJson[] | null } | null;
      sources: Source[];
    }
  | {
      type: 'categories';
      /** The categories a player takes one card from; one from each wins. */
      categories: string[];
      minPlayers: number;
      maxPlayers: number;
      sources: Source[];
    }
  | {
      type: 'hands';
      /** The sides that score (two partnerships) and, for a game with seats, which seats are on each. */
      sides: [string, string];
      seats: [number[], number[]] | null;
      inputs: HandInputJson[];
      rules: HandRuleJson[];
      counters: HandCounterJson[];
      target: number | null;
      rounds: number | null;
      direction: 'high' | 'low';
      sources: Source[];
    }
  | { type: 'none'; why: string; sources: Source[] }
  | { type: 'needs-custom'; reason: string; sources: Source[] };

/** The kinds of calculator a visitor can play; the others are a note and the rules. */
export type PlayableCalculator = Extract<
  CalculatorJson,
  { type: 'scoreboard' | 'sheet' | 'teams' | 'categories' | 'hands' }
>;

export const isPlayable = (c: CalculatorJson | undefined): c is PlayableCalculator =>
  c?.type === 'scoreboard' ||
  c?.type === 'sheet' ||
  c?.type === 'teams' ||
  c?.type === 'categories' ||
  c?.type === 'hands';

/** The kinds of calculator that are a note and the rules: why there is none, or that a custom one is wanted. */
export type NoteCalculator = Extract<CalculatorJson, { type: 'none' | 'needs-custom' }>;

export const isNote = (c: CalculatorJson | undefined): c is NoteCalculator =>
  c?.type === 'none' || c?.type === 'needs-custom';

/** A game's approved cards, each part read, or absent. */
export interface GameCards {
  setup?: SetupCardJson;
  scoring?: ScoringJson;
  calculator?: CalculatorJson;
  howto?: HowtoJson;
}

// Readers: stored text is data from outside, so each checks its own shape.

type Obj = Record<string, unknown>;
const obj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 600): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
/** Hands are played by four in two partnerships: each side seats two, and together they seat 1 to 4 once each (api/_lib/storedCard.ts says the same). */
const partnerships = (sides: [number[], number[]]) =>
  sides[0].length === 2 && [...sides[0], ...sides[1]].sort().join() === '1,2,3,4';
const int = (v: unknown, min = 0): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= CARD_BOUNDS.intMax;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const list = (v: unknown, ok: (x: unknown) => boolean, max = 200): boolean =>
  Array.isArray(v) && v.length <= max && v.every(ok);
const orNull = (v: unknown, ok: (x: unknown) => boolean): boolean => v === null || ok(v);
const optional = (v: unknown, ok: (x: unknown) => boolean): boolean => v === undefined || ok(v);

const isSource = (v: unknown): boolean =>
  obj(v) &&
  int(v.book, 1) &&
  int(v.page, 1) &&
  (v.endPage === undefined || v.endPage === (v.page as number) + 1) &&
  str(v.quote, 1200);
/** A line's sources: none (a line the owner wrote), or up to six, each whole. */
const isCited = (v: unknown): boolean => obj(v) && list(v.sources, isSource, SOURCES_MAX);
/** A calculator's or sheet box's sources: at least one. */
const isCitedOnce = (v: unknown): boolean => isCited(v) && (v as { sources: unknown[] }).sources.length > 0;
const direction = (v: unknown): boolean => v === 'high' || v === 'low';

const isLine = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, 60) &&
  isCited(v) &&
  list(
    v.text,
    (t) => typeof t === 'string' || (obj(t) && (str(t.n, CARD_BOUNDS.tokenMax) || str(t.pick, CARD_BOUNDS.tokenMax))),
    CARD_BOUNDS.segmentsMax,
  ) &&
  (v.text as unknown[]).length > 0 &&
  orNull(v.counts, (c) => list(c, (n) => int(n, 1), CARD_BOUNDS.countsMax)) &&
  orNull(v.level, (l) => l === 'new' || l === 'experienced') &&
  typeof v.starts === 'boolean';

function readSetup(v: unknown): SetupCardJson | null {
  return obj(v) &&
    list(v.counts, (n) => int(n, 1), CARD_BOUNDS.countsMax) &&
    (v.counts as unknown[]).length > 0 &&
    typeof v.levels === 'boolean' &&
    list(v.lines, isLine) &&
    optional(v.nobodyStarts, (b) => typeof b === 'boolean')
    ? (v as unknown as SetupCardJson)
    : null;
}

/** A rule as stored: an older one has no `counts`, which means every count. */
const isRule = (r: unknown): boolean =>
  obj(r) &&
  str(r.id, 60) &&
  str(r.text) &&
  (r.end === undefined || typeof r.end === 'boolean') &&
  (r.outcome === undefined ||
    r.outcome === null ||
    r.outcome === 'win' ||
    r.outcome === 'lose' ||
    r.outcome === 'neither') &&
  isCited(r) &&
  (r.counts === undefined || orNull(r.counts, (c) => list(c, (n) => int(n, 1), CARD_BOUNDS.countsMax)));

const isHowtoLine = (l: unknown): boolean =>
  obj(l) &&
  str(l.id, 60) &&
  HOWTO_SECTIONS.some((s) => s.key === l.section) &&
  str(l.text) &&
  isCited(l) &&
  orNull(l.counts, (c) => list(c, (n) => int(n, 1), CARD_BOUNDS.countsMax)) &&
  orNull(l.level, (x) => x === 'new' || x === 'experienced') &&
  (l.phase === undefined || orNull(l.phase, (p) => str(p, 40)));

function readHowto(v: unknown): HowtoJson | null {
  return obj(v) && list(v.lines, isHowtoLine) ? (v as unknown as HowtoJson) : null;
}

function readScoring(v: unknown): ScoringJson | null {
  if (!obj(v) || !list(v.rules, isRule)) return null;
  return {
    rules: (v.rules as ScoringRuleJson[]).map((r) => ({
      ...r,
      counts: r.counts ?? null,
      outcome: r.outcome ?? (r.end ? 'neither' : null),
    })),
  };
}

const isCategory = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, 60) &&
  str(v.label, 80) &&
  isCitedOnce(v) &&
  orNull(v.rate, (r) => obj(r) && int(r.count, CARD_BOUNDS.rateCountMin) && int(r.points, CARD_BOUNDS.ratePointsMin)) &&
  orNull(v.held, (n) => int(n, 1)) &&
  !(v.rate !== null && v.held !== null);

const isKind = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, 60) &&
  isCited(v) &&
  str(v.label, 80) &&
  str(v.note, 120) &&
  int(v.points, 1) &&
  (v.to === 'self' || v.to === 'other' || v.to === 'minus');

const isBand = (v: unknown): boolean => obj(v) && int(v.from) && str(v.name, 80);
const bands = (v: unknown): boolean => orNull(v, (b) => list(b, isBand, 12));
const kinds = (v: unknown): boolean => list(v, isKind, 12) && (v as unknown[]).length > 0;

const MAX_COUNT = CARD_BOUNDS.countsMax;
const isPlayersTarget = (v: unknown): boolean => obj(v) && int(v.players, 1) && int(v.target, 1);

// A hand's values and conditions are a small tree: bounded in depth, so stored text can't be made to recurse forever.
const VALUE_DEPTH = 5;
function isValue(v: unknown, depth = VALUE_DEPTH): boolean {
  if (num(v)) return Number.isInteger(v) && Math.abs(v) <= CARD_BOUNDS.intMax;
  if (!obj(v) || depth === 0) return false;
  if ('in' in v) return str(v.in, 60);
  if ('sum' in v)
    return str(v.sum, 60) && (v.where === undefined || list(v.where, (c) => isCondition(c, depth - 1), 6));
  return (v.op === '+' || v.op === '-' || v.op === '*') && isValue(v.a, depth - 1) && isValue(v.b, depth - 1);
}
function isCondition(v: unknown, depth = VALUE_DEPTH): boolean {
  return (
    obj(v) &&
    (v.cmp === '<' || v.cmp === '<=' || v.cmp === '=' || v.cmp === '>=' || v.cmp === '>') &&
    isValue(v.a, depth) &&
    isValue(v.b, depth)
  );
}
const isTo = (v: unknown): boolean =>
  v === 'self' || v === 'other' || (obj(v) && (str(v.pick, 60) || str(v.otherThan, 60)));
const isInput = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, 60) &&
  (v.kind === 'pick' || v.kind === 'number' || v.kind === 'tick') &&
  str(v.label, 80) &&
  (v.per === 'hand' || v.per === 'seat') &&
  int(v.min) &&
  int(v.max) &&
  (v.max as number) >= (v.min as number) &&
  optional(v.total, (n) => int(n, 1)) &&
  optional(v.buttons, (b) => typeof b === 'boolean');
const isHandRule = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, 60) &&
  isCited(v) &&
  (v.for === 'hand' || v.for === 'seat' || v.for === 'side') &&
  list(v.when, (c) => isCondition(c), 6) &&
  list(v.give, (g) => obj(g) && isTo(g.to) && isValue(g.points), 4) &&
  list(v.counters, (c) => obj(c) && str(c.id, 60) && isValue(c.add), 4);
const isHandCounter = (v: unknown): boolean =>
  obj(v) && str(v.id, 60) && str(v.label, 80) && int(v.at, 2) && int(v.points, CARD_BOUNDS.ratePointsMin);

function readCalculator(v: unknown): CalculatorJson | null {
  if (!obj(v)) return null;
  switch (v.type) {
    case 'scoreboard':
      return orNull(v.target, num) &&
        orNull(v.targetByCount, (t) => list(t, isPlayersTarget, MAX_COUNT)) &&
        (v.tokens === null || v.tokens === 'heart') &&
        orNull(v.rounds, (r) => int(r, CARD_BOUNDS.roundsMin)) &&
        direction(v.direction) &&
        num(v.start) &&
        typeof v.negatives === 'boolean' &&
        optional(v.roundName, (n) => (ROUND_NAMES as readonly unknown[]).includes(n)) &&
        optional(v.wentOut, (b) => typeof b === 'boolean') &&
        optional(v.handTotal, (t) => obj(t) && int(t.points, 1) && typeof t.moon === 'boolean') &&
        isCitedOnce(v)
        ? (v as unknown as CalculatorJson)
        : null;
    case 'sheet':
      return direction(v.direction) && list(v.categories, isCategory, 60) && (v.categories as unknown[]).length > 0
        ? (v as unknown as CalculatorJson)
        : null;
    case 'teams':
      return orNull(v.target, num) &&
        orNull(v.turnSeconds, (n) => int(n, CARD_BOUNDS.turnSecondsMin)) &&
        (v.unit === 'points' || v.unit === 'cards') &&
        int(v.turns, 1) &&
        str(v.turnsLabel, 40) &&
        kinds(v.kinds) &&
        orNull(v.names, (n) => list(n, (x) => str(x, 40)) && (n as unknown[]).length === 2) &&
        bands(v.bands) &&
        orNull(v.twoPlayer, (t) => obj(t) && kinds(t.kinds) && str(t.turnsLabel, 40) && bands(t.bands)) &&
        isCitedOnce(v)
        ? (v as unknown as CalculatorJson)
        : null;
    case 'categories':
      return list(v.categories, (c) => str(c, 40), 8) &&
        (v.categories as unknown[]).length >= 2 &&
        int(v.minPlayers, 1) &&
        int(v.maxPlayers, 1) &&
        (v.maxPlayers as number) >= (v.minPlayers as number) &&
        (v.maxPlayers as number) <= MAX_COUNT &&
        isCitedOnce(v)
        ? (v as unknown as CalculatorJson)
        : null;
    case 'hands':
      return list(v.sides, (x) => str(x, 40)) &&
        (v.sides as unknown[]).length === 2 &&
        orNull(
          v.seats,
          (q) =>
            list(q, (t) => list(t, (n) => int(n, 1) && (n as number) <= MAX_COUNT, MAX_COUNT), 2) &&
            (q as unknown[]).length === 2 &&
            partnerships(q as [number[], number[]]),
        ) &&
        list(v.inputs, isInput, 8) &&
        list(v.rules, isHandRule, 20) &&
        (v.rules as unknown[]).length > 0 &&
        list(v.counters, isHandCounter, 4) &&
        orNull(v.target, num) &&
        orNull(v.rounds, (r) => int(r, CARD_BOUNDS.roundsMin)) &&
        direction(v.direction) &&
        isCitedOnce(v)
        ? (v as unknown as CalculatorJson)
        : null;
    case 'none':
      return str(v.why) && isCited(v) ? (v as unknown as CalculatorJson) : null;
    case 'needs-custom':
      return str(v.reason) && isCited(v) ? (v as unknown as CalculatorJson) : null;
    default:
      return null;
  }
}

/**
 * The card with each older single source (`book`, `page`, `quote` in a line, or a calculator's `source`) turned
 * into a `sources` list, all the way down, so a card stored before #594 reads as a list of one. api/_lib/cardSources.ts
 * has the same function, which a test holds equal.
 */
function upgradeSources(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(upgradeSources);
  if (!obj(v)) return v;
  const whole = 'book' in v && 'page' in v && 'quote' in v && !('sources' in v);
  const kept = Object.entries(v).filter(([k]) => !['book', 'page', 'quote'].includes(k));
  const out = Object.fromEntries(
    kept.map(([k, x]): [string, unknown] =>
      k === 'source' ? ['sources', x === null ? [] : [x]] : [k, k === 'sources' ? x : upgradeSources(x)],
    ),
  );
  if (whole) out.sources = v.book === null ? [] : [{ book: v.book, page: v.page, quote: v.quote }];
  return out;
}

/** The JSON text as a value, or undefined for text that isn't JSON. */
function parse(body: string): unknown {
  try {
    return upgradeSources(JSON.parse(body));
  } catch {
    return undefined;
  }
}

/** One part's text read as its kind, or null when it isn't that part's shape. */
export function readCard(
  kind: CardKind,
  body: string,
): SetupCardJson | ScoringJson | CalculatorJson | HowtoJson | null {
  const json = parse(body);
  return kind === 'setup'
    ? readSetup(json)
    : kind === 'scoring'
      ? readScoring(json)
      : kind === 'howto'
        ? readHowto(json)
        : readCalculator(json);
}

/** What the games answer carries for each approved part. */
export interface AnsweredCard {
  gameId: string;
  kind: string;
  body: string;
}

/** The approved cards by game (its slug): each part that reads, and the games that have at least one. */
export function readCards(answered: readonly AnsweredCard[]): ReadonlyMap<string, GameCards> {
  const cards = new Map<string, GameCards>();
  for (const { gameId, kind, body } of answered) {
    if (!(CARD_KINDS as readonly string[]).includes(kind)) continue;
    const card = readCard(kind as CardKind, body);
    if (card) cards.set(gameId, { ...cards.get(gameId), [kind]: card });
  }
  return cards;
}

/**
 * The cards a page shows for a game's part (#575): each kind from the part's own card where it has one,
 * else the game's, so a part with only a scoring card still shows the game's setup and calculator.
 */
export function cardsOf(
  cards: ReadonlyMap<string, GameCards> | undefined,
  slug: string,
  part?: string,
): GameCards | undefined {
  const own = part ? cards?.get(`${slug}.${part}`) : undefined;
  const game = cards?.get(slug);
  if (!own) return game;
  return { ...game, ...own };
}

// Adapters: the data as the components already read it.

/** Whether a line holds for every count the card has: no counts given, or all of them. */
const forEveryCount = (l: { counts: number[] | null }, all: readonly number[]): boolean =>
  l.counts === null || all.every((n) => l.counts!.includes(n));

/**
 * A line's sources as the page draws them: the first one's page and quote (and its rulebook tab, whose chip says
 * the tab's short name), the rest as `more`. `books` is the tab of each rulebook the card was drafted from
 * (rulebooks' cardBooks): a source in a book past the list is in none the page can open, so it has no chip. With
 * no list, every source is in the game's own. A line with no sources left has no chip.
 */
function citesOf(
  sources: readonly Source[],
  books?: readonly (string | undefined)[],
): { page?: number; endPage?: number; quote?: string; part?: string; more?: Cite[] } {
  const [first, ...rest] = sources.flatMap((s): Cite[] => {
    if (books && s.book > books.length) return [];
    const part = books?.[s.book - 1];
    return [
      {
        page: s.page,
        ...(s.endPage === undefined ? {} : { endPage: s.endPage }),
        quote: s.quote,
        ...(part === undefined ? {} : { part }),
      },
    ];
  });
  if (!first) return {};
  return { ...first, ...(rest.length > 0 ? { more: rest } : {}) };
}

/**
 * The setup card the page reads, from a stored one. The rulebook decides who
 * starts: a line that says so has its page chip; for a card with none the
 * game's own last step is the link to the first-player picker (withPickFirst).
 * A line of the card with `{ pick }` in its words is that link already, so the
 * card never adds the automatic step too. Blue marks only a number that
 * changes with the player picker, so a line for every count is drawn plain.
 * `tab` is the rulebook tab the card is for: its lines cite that tab's book
 * (book 1), so their chips say its short name before the page. `books` is the
 * tab of each book the card was drafted from, in their numbers' order.
 */
export function setupCardOf(
  json: SetupCardJson,
  tab?: { slug: string; label: string },
  books: readonly (string | undefined)[] | undefined = tab && [tab.slug, undefined],
): SetupCard {
  const card: SetupCard = {
    counts: json.counts,
    tags: tab ? { [tab.slug]: tab.label } : {},
    ...(json.levels ? { levels: true } : {}),
    lines: (players, experienced = false) =>
      json.lines
        .filter(
          (l) =>
            (l.counts === null || l.counts.includes(players)) &&
            (l.level === null || (l.level === 'experienced') === experienced),
        )
        .map((l): SetupLine => {
          const plain = forEveryCount(l, json.counts);
          return {
            id: l.id,
            text: plain ? l.text.map((t) => (typeof t !== 'string' && 'n' in t ? t.n : t)) : (l.text as SetupText),
            ...citesOf(l.sources, books),
          };
        }),
  };
  const picks = (l: SetupCardJson['lines'][number]) => l.text.some((t) => typeof t !== 'string' && 'pick' in t);
  return json.nobodyStarts || json.lines.some((l) => l.starts || picks(l)) ? card : withPickFirst(card);
}

/**
 * A base game's setup card with an extension's for the counts only the
 * extension seats (Catan's 5 and 6): at those, the extension's steps, which
 * are the whole setup for that table.
 */
export function withExtension(base: SetupCard, extension: SetupCard): SetupCard {
  const more = extension.counts.filter((n) => !base.counts.includes(n));
  if (more.length === 0) return base;
  return {
    counts: [...base.counts, ...more].sort((a, b) => a - b),
    tags: { ...base.tags, ...extension.tags },
    ...((base.levels || extension.levels) && { levels: true }),
    asks: true,
    lines: (players, experienced) => (more.includes(players) ? extension : base).lines(players, experienced),
  };
}

/**
 * A stored rule as the page says it. Blue marks only a number that changes
 * with the player picker, so the `**4**` stars stay only in a rule that is for
 * some counts and are dropped from any other.
 */
export const plainRule = (text: string, counts: readonly number[] | null = null): string =>
  counts === null ? text.replaceAll('**', '') : text;

/** "For 2 players: ", "For 2 or 3 players: ", "For 2, 3 or 4 players: ": which counts a rule is for. */
export function forCounts(counts: readonly number[]): string {
  const last = counts.at(-1)!;
  const rest = counts.slice(0, -1);
  const who = rest.length === 0 ? String(last) : `${rest.join(', ')} or ${last}`;
  return `For ${who} ${counts.length === 1 && last === 1 ? 'player' : 'players'}: `;
}

/** One line of the How to play card as the page draws it: its text, whether it is for some counts only (blue numbers), and its page. */
export interface HowtoLine extends Cites {
  id: string;
  section: HowtoSection;
  text: string;
  /** The line is for some counts only, so its `**n**` numbers are blue. */
  counted: boolean;
  /** The phase heading a turn line sits under; none (null or missing) for a line in no phase. */
  phase?: string | null;
}

/**
 * The lines the How to play card shows for `players` (null when no count is
 * picked). A line for some counts shows only at one of them, its changing
 * numbers blue; with no count picked every line shows, one for some counts
 * saying which ("For 2 or 3 players: ") with no blue. A line for one level shows only at that level (`experienced`).
 */
export function howtoLinesOf(
  json: HowtoJson,
  players: number | null,
  experienced = false,
  books?: readonly (string | undefined)[],
): HowtoLine[] {
  return json.lines
    .filter(
      (l) =>
        (l.counts === null || players === null || l.counts.includes(players)) &&
        (l.level === null || (l.level === 'experienced') === experienced),
    )
    .map((l) => {
      const counted = l.counts !== null && players !== null;
      const text =
        l.counts === null
          ? plainRule(l.text)
          : players === null
            ? `${forCounts(l.counts)}${plainRule(l.text)}`
            : l.text;
      return {
        id: l.id,
        section: l.section,
        text,
        counted,
        phase: l.section === 'turn' ? (l.phase ?? null) : null,
        ...citesOf(l.sources, books),
      };
    });
}

/** Every count a game seats, for one with no setup card to say; none for a range too wide to be a row of chips. */
export function seatsOfGame({ min, max }: { min: number; max: number }): number[] {
  return max - min < 10 ? Array.from({ length: max - min + 1 }, (_, i) => min + i) : [];
}

/**
 * The counts a card's Scoring Rules can be picked for: the setup card's and the rules' own. `differ` says
 * whether any two of them read different rules, which is when a picker is worth showing.
 * `seats` leaves out the counts outside it, for a game that takes no other (one inside a deck).
 */
export function ruleCountsOf(
  json: ScoringJson,
  setupCounts: readonly number[] = [],
  seats?: { min: number; max: number },
): { counts: number[]; differ: boolean } {
  const counts = [...new Set([...setupCounts, ...json.rules.flatMap((r) => r.counts ?? [])])]
    .filter((n) => !seats || (n >= seats.min && n <= seats.max))
    .sort((x, y) => x - y);
  const at = (n: number) => json.rules.map((r) => r.counts === null || r.counts.includes(n)).join();
  return { counts, differ: counts.some((n) => at(n) !== at(counts[0]!)) };
}

/**
 * The Scoring Rules lines the page reads for `players`, from a stored card. A
 * rule for some counts shows only at one of them, its changing numbers blue;
 * with no count known (null) every rule shows, one for some counts saying
 * which ("For 2 or 3 players: ") with no blue.
 */
export const ruleLinesOf = (
  json: ScoringJson,
  players: number | null,
  books?: readonly (string | undefined)[],
): RuleLine[] =>
  json.rules
    .filter((r) => r.counts === null || players === null || r.counts.includes(players))
    .map((r) => ({
      text:
        r.counts === null
          ? plainRule(r.text)
          : players === null
            ? `${forCounts(r.counts)}${plainRule(r.text)}`
            : r.text,
      ...((r.outcome ?? (r.end ? 'neither' : null)) && { outcome: r.outcome ?? 'neither' }),
      ...citesOf(r.sources, books),
    }));

/** The players a calculator seats: the setup card's counts, else two to six. */
export function seatsOf(setup: SetupCardJson | undefined): { min: number; max: number } {
  return setup ? { min: Math.min(...setup.counts), max: Math.max(...setup.counts) } : { min: 2, max: 6 };
}

/**
 * The teams calculator's rules as the team pad reads them: the card's kinds,
 * turns, team names, ratings and two-player way, with a turn on the table
 * timer (the card's `turnSeconds`, else a minute). The pad's own switches
 * stay the table's.
 */
export function teamRulesOf(
  json: Extract<CalculatorJson, { type: 'teams' }>,
  name: string,
  rules: (players: number | null) => readonly RuleLine[],
): TeamGameRules {
  return {
    name,
    unit: json.unit,
    seconds: json.turnSeconds ?? 60,
    turns: json.turns,
    turnsLabel: json.turnsLabel,
    kinds: json.kinds,
    // Sides of any size, so no count, but with a two-player way the teams' rules are those for four (two a side).
    rules: rules(json.twoPlayer ? 4 : null),
    ...(json.names && { teamNames: json.names }),
    ...(json.bands && { bands: json.bands }),
    ...(json.twoPlayer && {
      twoPlayer: { kinds: json.twoPlayer.kinds, turnsLabel: json.twoPlayer.turnsLabel, rules: rules(2) },
    }),
  };
}
