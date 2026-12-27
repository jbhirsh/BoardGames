/**
 * Stored game cards (#517, game_cards), readers and adapters. Drafted by api/_lib/cardDraft.ts,
 * owner-approved per part, in the `approvedCards` answer. Kinds: setup (SetupCardJson), scoring
 * (ScoringJson), calculator (CalculatorJson). Lines cite up to six server-verified `sources`
 * (`book` 1 is own; cardBooks). `{ n }` varies by count; `{ pick }` links the picker. Readers return
 * null on bad shapes.
 */
import { numbersPlain } from './lineMarks';
import { withPickFirst } from './setupLines';
import type { RuleLine, TeamGameRules } from './scoreCalculators';
import type { Cite, Cites, SetupCard, SetupLine, SetupText } from './setupTypes';

export const CARD_KINDS = ['setup', 'scoring', 'calculator', 'howto'] as const;

/**
 * Stored card read bounds, mirrored in CARD_BOUNDS (api/_lib/cardDraft.ts; no cross-imports), so
 * server-accepted cards are readable. A test holds them equal.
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

/** A line's rulebook source: book (1 is own), page, quoted words. */
export interface Source {
  book: number;
  page: number;
  /** Set only for a quote cut by a page break (#594): the page after `page`, where it ends. */
  endPage?: number;
  quote: string;
}

/** The most sources one line or calculator cites (api/_lib/cardSources.ts says the same). */
const SOURCES_MAX = 6;
/** A turn on the timer, in seconds: the timer's own bounds (utils/tableTimer.ts), held equal by a test. */
export const TURN_MIN = 5;
export const TURN_MAX = 600;

/**
 * A line's sources: up to six (#594). Owner-written lines (#517 edit mode) have none, so no chip or quote.
 */
interface Cited {
  sources: Source[];
}

interface SetupLineJson extends Cited {
  id: string;
  /**
   * Words, `{ n }` for count-varying numbers, `{ pick }` linking the first-player picker (owner-added, never drafted).
   */
  text: (string | { n: string } | { pick: string })[];
  /** The player counts the line is for; null for every count. */
  counts: number[] | null;
  /** New players or Experienced only; null for both. */
  level: 'new' | 'experienced' | null;
  /** The line that names who starts, as the rulebook says (none when it doesn't), drawn with its page chip. */
  starts: boolean;
}

/** A sentence of the rules about who starts, with where it says so (no source for the owner's own words). */
export interface SetupFact extends Cited {
  text: string;
}

export interface SetupCardJson {
  /** Every count the card has lines for. */
  counts: number[];
  /** Some line is for one level only: the card has a New players / Experienced choice. */
  levels: boolean;
  lines: SetupLineJson[];
  /** The game has no first player, so the card adds no step that picks one. */
  nobodyStarts?: boolean;
  /** The rules fix who goes first, so there is nobody to pick. */
  starter?: SetupFact;
  /** The game can be played in teams: Pick a player offers Team. */
  teams?: boolean;
  /** Two teams take turns on the timer. */
  teamTimer?: boolean;
  /** A turn's length on the timer; a game without one has no timer. */
  turnSeconds?: number;
  /** The two teams' own names. */
  teamNames?: [string, string];
  /** The rules name the first of `teamNames` to start, which leaves one of its players to pick. */
  startingTeam?: SetupFact;
}

interface ScoringRuleJson extends Cited {
  id: string;
  /** `**4**` draws the 4 blue, in a rule that has `counts`. */
  text: string;
  /** The player counts the rule is for; null for every count. */
  counts: number[] | null;
  /** How this line ends the game (win, lose, end); null if not an ending. */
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
   * A turn line's round phase as the rulebook names it, its heading; null or absent (older drafts) for
   * none.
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

/** A score box: a rate (`count` make `points`, locked) or typed points. */
export interface SheetCategoryJson {
  sources: Source[];
  id: string;
  label: string;
  rate: { count: number; points: number } | null;
  /** A one-holder box (Longest Road): the holder's points; null for typed or counted. */
  held: number | null;
}

/** One kind of point a team's turn can bring (Taboo's "guessed", Poetry's "NO!"), with a stepper on the pad. */
export interface PointKindJson extends Cited {
  id: string;
  label: string;
  /** What one is worth, in words, under the label; '' when the label says it all. */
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

/** A hand input: pick (side), number or tick, per hand or seat. */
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

/** A hand-rule number: constant, input (`in`), side-wide sum (`sum`, seats passing all `where`), or arithmetic. */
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

/** Who gets a rule's points: the seat or side, the picked side, or everyone else. */
export type HandTo = 'self' | { pick: string } | { otherThan: string } | 'other';

/** A hand rule: first in its `for` group with all conditions met scores. */
export interface HandRuleJson extends Cited {
  id: string;
  for: 'hand' | 'seat' | 'side';
  when: HandCondition[];
  give: { to: HandTo; points: HandValue }[];
  /** A counter the rule adds to, for the side the rule scored for. */
  counters: { id: string; add: HandValue }[];
}

/** A running count; on reaching `at` it subtracts and awards `points` (negative penalizes). */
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
      /** Target per player count (Love Letter: 6, 5, 4, 3), overriding `target`; or null. */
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
      /** A hand's points total, warned on mismatch; with `moon`, one may take all. */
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

/** Note-and-rules kinds: why no calculator, or custom wanted. */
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
/** Partnership hands: two sides of two, seats 1–4 once each (matches api/_lib/storedCard.ts). */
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

const isFact = (f: unknown): boolean => isCited(f) && str((f as Obj).text);

/** Whether a setup card's facts about who starts and the timer, each of them optional, are as stored. */
const hasStartFacts = (v: Record<string, unknown>): boolean =>
  optional(v.starter, isFact) &&
  optional(v.teams, (b) => typeof b === 'boolean') &&
  optional(v.teamTimer, (b) => typeof b === 'boolean') &&
  optional(v.turnSeconds, (n) => int(n, TURN_MIN) && (n as number) <= TURN_MAX) &&
  optional(v.teamNames, (n) => list(n, (name) => str(name, 80), 2) && (n as unknown[]).length === 2) &&
  optional(v.startingTeam, isFact);

function readSetup(v: unknown): SetupCardJson | null {
  return obj(v) &&
    list(v.counts, (n) => int(n, 1), CARD_BOUNDS.countsMax) &&
    (v.counts as unknown[]).length > 0 &&
    typeof v.levels === 'boolean' &&
    list(v.lines, isLine) &&
    optional(v.nobodyStarts, (b) => typeof b === 'boolean') &&
    hasStartFacts(v)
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
  (v.note === '' || str(v.note, 120)) &&
  int(v.points, 1) &&
  (v.to === 'self' || v.to === 'other' || v.to === 'minus');

const isBand = (v: unknown): boolean => obj(v) && int(v.from) && str(v.name, 80);
const bands = (v: unknown): boolean => orNull(v, (b) => list(b, isBand, 12));
const kinds = (v: unknown): boolean => list(v, isKind, 12) && (v as unknown[]).length > 0;

const MAX_COUNT = CARD_BOUNDS.countsMax;
const isPlayersTarget = (v: unknown): boolean => obj(v) && int(v.players, 1) && int(v.target, 1);

// Value and condition trees are depth-bounded, so stored text can't recurse forever.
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
 * Converts pre-#594 single sources (`book`, `page`, `quote`, or `source`) to `sources` lists, deeply. Matches
 * api/_lib/cardSources.ts, held equal by test.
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

/** What the `approvedCards` answer carries for each approved part. */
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

/** What Pick a player and the table timer read from a setup card. */
export type TableFacts = Pick<
  SetupCardJson,
  'starter' | 'teams' | 'teamTimer' | 'turnSeconds' | 'teamNames' | 'startingTeam'
>;

/** A tab's facts (#575): the game's, under whatever the tab's own card says. */
export function tableFactsOf(
  cards: ReadonlyMap<string, GameCards> | undefined,
  slug: string,
  part?: string,
): TableFacts {
  return { ...cards?.get(slug)?.setup, ...(part ? cards?.get(`${slug}.${part}`)?.setup : undefined) };
}

/**
 * A tab's timer page, or none without a turn length. `?game=` names a tab whose own card sets
 * one, so the timer reads that card.
 */
export function timerPathOf(
  cards: ReadonlyMap<string, GameCards> | undefined,
  slug: string,
  part?: string,
): string | undefined {
  if (tableFactsOf(cards, slug, part).turnSeconds === undefined) return undefined;
  const own = part && cards?.get(`${slug}.${part}`)?.setup?.turnSeconds !== undefined;
  return own ? `/timer/${slug}?game=${part}` : `/timer/${slug}`;
}

/** Pick a player for a tab. `?game=` names a tab with its own setup card, so the page reads it. */
export function firstPathOf(
  cards: ReadonlyMap<string, GameCards> | undefined,
  slug: string,
  part: string | undefined,
): string {
  const named = cards?.get(`${slug}.${part}`)?.setup !== undefined;
  return named ? `/first/${slug}?game=${part}` : `/first/${slug}`;
}

/** A part's cards (#575): each kind from the part's card, else the game's. */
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
 * Sources as drawn: first page, quote and tab; rest as `more`. `books` maps books to tabs (cardBooks); books
 * past it get no chip; no list means own. No sources, no chip.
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

/** A setup line's pieces with `{ n }` and `**5**` as plain words, and its pick link kept. */
function plainPieces(text: SetupCardJson['lines'][number]['text']): SetupText {
  const words = text.map((t) => (typeof t !== 'string' && 'n' in t ? t.n : t));
  if (!words.some((t) => typeof t === 'string' && t.includes('**'))) return words;
  // Stars can open in one piece and close in the next, so join the words between links.
  const joined: SetupText[number][] = [];
  for (const t of words) {
    const last = joined.at(-1);
    if (typeof t === 'string' && typeof last === 'string') joined[joined.length - 1] = last + t;
    else joined.push(t);
  }
  return joined.map((t) => (typeof t === 'string' ? numbersPlain(t) : t));
}

/**
 * The page's setup card from a stored one. A sourced starter line has a chip; else the last step
 * links the picker, unless a `{ pick }` line does. Blue only for count-varying numbers. `tab` is
 * the card's book 1.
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
            text: plain ? plainPieces(l.text) : (l.text as SetupText),
            ...citesOf(l.sources, books),
          };
        }),
  };
  const picks = (l: SetupCardJson['lines'][number]) => l.text.some((t) => typeof t !== 'string' && 'pick' in t);
  return json.nobodyStarts || json.lines.some((l) => l.starts || picks(l)) ? card : withPickFirst(card);
}

/** The base setup card, with an extension's steps for counts only it seats (Catan 5, 6). */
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

/** A stored rule as shown: `**4**` stars (blue) kept only in count-specific rules. Bold words keep theirs. */
export const plainRule = (text: string, counts: readonly number[] | null = null): string =>
  counts === null ? numbersPlain(text) : text;

/** "For 2 players: ", "For 2 or 3 players: ", "For 2, 3 or 4 players: ": which counts a rule is for. */
export function forCounts(counts: readonly number[]): string {
  const last = counts.at(-1)!;
  const rest = counts.slice(0, -1);
  const who = rest.length === 0 ? String(last) : `${rest.join(', ')} or ${last}`;
  return `For ${who} ${counts.length === 1 && last === 1 ? 'player' : 'players'}: `;
}

// For a line that opens on its list, the counts go on a line above.
const OPENS_LIST = /^(?:[-•]\s|\d{1,2}[.)]\s|\|)/;

/** A stored rule or line as shown for `players`: with no count picked, one for some counts says which. */
const saidFor = ({ text, counts }: { text: string; counts: number[] | null }, players: number | null): string =>
  counts !== null && players === null
    ? `${forCounts(counts)}${OPENS_LIST.test(text) ? '\n' : ''}${plainRule(text)}`
    : plainRule(text, counts);

/** A How to play line as drawn: its text and its page. */
export interface HowtoLine extends Cites {
  id: string;
  section: HowtoSection;
  text: string;
  /** The phase heading a turn line sits under; none (null or missing) for a line in no phase. */
  phase?: string | null;
}

/**
 * How to play lines for `players` (null unpicked). Count lines show only then, numbers blue; unpicked, all show,
 * prefixed ("For 2 or 3 players: "). Level lines show only at that level (`experienced`).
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
    .map((l) => ({
      id: l.id,
      section: l.section,
      text: saidFor(l, players),
      phase: l.section === 'turn' ? (l.phase ?? null) : null,
      ...citesOf(l.sources, books),
    }));
}

/** Every seated count, for games without setup cards; none if too wide for chips. */
export function seatsOfGame({ min, max }: { min: number; max: number }): number[] {
  return max - min < 10 ? Array.from({ length: max - min + 1 }, (_, i) => min + i) : [];
}

/**
 * Counts pickable for Scoring Rules (setup card's and rules'). `differ`: whether counts read different
 * rules. `seats` excludes other counts (deck games).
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
 * Scoring Rules lines for `players`. Count rules show only then, numbers blue; with null all show,
 * prefixed ("For 2 or 3 players: ").
 */
export const ruleLinesOf = (
  json: ScoringJson,
  players: number | null,
  books?: readonly (string | undefined)[],
): RuleLine[] =>
  json.rules
    .filter((r) => r.counts === null || players === null || r.counts.includes(players))
    .map((r) => ({
      text: saidFor(r, players),
      ...((r.outcome ?? (r.end ? 'neither' : null)) && { outcome: r.outcome ?? 'neither' }),
      ...citesOf(r.sources, books),
    }));

/** The players a calculator seats: the setup card's counts, else two to six. */
export function seatsOf(setup: SetupCardJson | undefined): { min: number; max: number } {
  return setup ? { min: Math.min(...setup.counts), max: Math.max(...setup.counts) } : { min: 2, max: 6 };
}

/**
 * Team pad rules from the card: kinds, turns, names, ratings, two-player way, timer (`turnSeconds`,
 * else a minute). Pad switches stay the table's.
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
    ...(json.target !== null && { target: json.target }),
    // Any-size sides mean no count, but with a two-player way, team rules are for four.
    rules: rules(json.twoPlayer ? 4 : null),
    ...(json.names && { teamNames: json.names }),
    ...(json.bands && { bands: json.bands }),
    ...(json.twoPlayer && {
      twoPlayer: { kinds: json.twoPlayer.kinds, turnsLabel: json.twoPlayer.turnsLabel, rules: rules(2) },
    }),
  };
}
