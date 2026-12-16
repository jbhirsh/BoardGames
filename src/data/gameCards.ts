/**
 * A game's cards stored in the database (#517, game_cards): the JSON each part
 * holds, its readers and the adapters into what the page already draws. The
 * cards are code for the games that have them (setup.ts, scoreCalculators.ts),
 * and these are the same things as data, for every other game: Generate
 * (api/_lib/cardDraft.ts, whose shapes these are) drafts them from the
 * rulebook, the owner approves each part on its own, and the games answer
 * carries the approved ones (GamesProvider), so they work offline like the
 * code cards. A code card for the same game wins.
 *
 * Three parts, one row each (`kind`); `body` is one of:
 *
 *   setup      SetupCardJson: the steps, each for the player counts and the
 *              level (new or experienced) it holds for.
 *   scoring    ScoringJson: the Scoring Rules lines, each with its page.
 *   calculator CalculatorJson: the Score Calculator's type and what the
 *              rulebook sets for it (target, rounds, categories, ...).
 *
 * Every line cites its source: the rulebook (`book`, 1 the game's own; Generate
 * takes nothing from another), the `page` and the `quote`, which the server
 * checked word for word against that page before storing it. In a scoring
 * rule is plain words (blue marks only what changes with the player picker), and in a setup step a number that changes
 * with the count is `{ n }`. Every reader returns null for JSON that isn't the
 * part's shape (stored data is read as data from outside), and the page then
 * shows nothing of that part.
 */
import { withPickFirst } from './setupLines';
import type { RuleLine, TeamGameRules } from './scoreCalculators';
import type { SetupCard, SetupLine, SetupText } from './setupTypes';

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
  countsMax: 20,
} as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** Where in the rulebook a line comes from: the book (1 is the game's own), the page and the rulebook's own words. */
interface Source {
  book: number;
  page: number;
  quote: string;
}

/**
 * Where a card line comes from: the rulebook's book, page and words, or all
 * three null for a line the owner wrote or added herself (#517's edit mode),
 * which has no rulebook evidence and so shows no page chip and no quote.
 */
interface Cited {
  book: number | null;
  page: number | null;
  quote: string | null;
}

interface SetupLineJson extends Cited {
  id: string;
  text: (string | { n: string })[];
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
}

interface ScoringRuleJson extends Cited {
  id: string;
  /** `**4**` draws the 4 blue, in a rule that has `counts`. */
  text: string;
  /** The player counts the rule is for; null for every count. */
  counts: number[] | null;
  /** The line that says when the game ends (at most one). */
  end: boolean;
}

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
}

/** The How to play card: its lines, in the order of the sections. */
export interface HowtoJson {
  lines: HowtoLineJson[];
}

export interface ScoringJson {
  rules: ScoringRuleJson[];
}

/** A box of a score sheet: a rate (`count` of it make `points`, so the points box is worked out and locked) or typed points. */
export interface SheetCategoryJson extends Source {
  id: string;
  label: string;
  rate: { count: number; points: number } | null;
}

export type CalculatorJson =
  | {
      type: 'scoreboard';
      /** The score that ends the game (or wins it); null for none. */
      target: number | null;
      /** A fixed number of rounds; null for none. */
      rounds: number | null;
      /** high: the highest total wins; low: the lowest. */
      direction: 'high' | 'low';
      start: number;
      negatives: boolean;
      source: Source;
    }
  | { type: 'sheet'; direction: 'high' | 'low'; categories: SheetCategoryJson[] }
  | { type: 'teams'; target: number | null; turnSeconds: number | null; source: Source }
  | { type: 'none'; why: string; source: Source | null }
  | { type: 'needs-custom'; reason: string; source: Source | null };

/** The kinds of calculator a visitor can play; the others are a note and the rules. */
export type PlayableCalculator = Extract<CalculatorJson, { type: 'scoreboard' | 'sheet' | 'teams' }>;

export const isPlayable = (c: CalculatorJson | undefined): c is PlayableCalculator =>
  c?.type === 'scoreboard' || c?.type === 'sheet' || c?.type === 'teams';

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
const int = (v: unknown, min = 0): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= CARD_BOUNDS.intMax;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const list = (v: unknown, ok: (x: unknown) => boolean, max = 200): boolean =>
  Array.isArray(v) && v.length <= max && v.every(ok);
const orNull = (v: unknown, ok: (x: unknown) => boolean): boolean => v === null || ok(v);

const isSource = (v: unknown): boolean => obj(v) && int(v.book, 1) && int(v.page, 1) && str(v.quote, 1200);
/** A line's source: complete, or all three null (a line the owner wrote); never part of one. */
const isCited = (v: unknown): boolean =>
  isSource(v) || (obj(v) && v.book === null && v.page === null && v.quote === null);
const direction = (v: unknown): boolean => v === 'high' || v === 'low';

const isLine = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, 60) &&
  isCited(v) &&
  list(v.text, (t) => typeof t === 'string' || (obj(t) && str(t.n, CARD_BOUNDS.tokenMax)), CARD_BOUNDS.segmentsMax) &&
  (v.text as unknown[]).length > 0 &&
  orNull(v.counts, (c) => list(c, (n) => int(n, 1), CARD_BOUNDS.countsMax)) &&
  orNull(v.level, (l) => l === 'new' || l === 'experienced') &&
  typeof v.starts === 'boolean';

function readSetup(v: unknown): SetupCardJson | null {
  return obj(v) &&
    list(v.counts, (n) => int(n, 1), CARD_BOUNDS.countsMax) &&
    (v.counts as unknown[]).length > 0 &&
    typeof v.levels === 'boolean' &&
    list(v.lines, isLine)
    ? (v as unknown as SetupCardJson)
    : null;
}

/** A rule as stored: an older one has no `counts`, which means every count. */
const isRule = (r: unknown): boolean =>
  obj(r) &&
  str(r.id, 60) &&
  str(r.text) &&
  typeof r.end === 'boolean' &&
  isCited(r) &&
  (r.counts === undefined || orNull(r.counts, (c) => list(c, (n) => int(n, 1), CARD_BOUNDS.countsMax)));

const isHowtoLine = (l: unknown): boolean =>
  obj(l) &&
  str(l.id, 60) &&
  HOWTO_SECTIONS.some((s) => s.key === l.section) &&
  str(l.text) &&
  isCited(l) &&
  orNull(l.counts, (c) => list(c, (n) => int(n, 1), CARD_BOUNDS.countsMax)) &&
  orNull(l.level, (x) => x === 'new' || x === 'experienced');

function readHowto(v: unknown): HowtoJson | null {
  return obj(v) && list(v.lines, isHowtoLine) ? (v as unknown as HowtoJson) : null;
}

function readScoring(v: unknown): ScoringJson | null {
  if (!obj(v) || !list(v.rules, isRule)) return null;
  return { rules: (v.rules as ScoringRuleJson[]).map((r) => ({ ...r, counts: r.counts ?? null })) };
}

const isCategory = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, 60) &&
  str(v.label, 80) &&
  isSource(v) &&
  orNull(v.rate, (r) => obj(r) && int(r.count, CARD_BOUNDS.rateCountMin) && int(r.points, CARD_BOUNDS.ratePointsMin));

function readCalculator(v: unknown): CalculatorJson | null {
  if (!obj(v)) return null;
  switch (v.type) {
    case 'scoreboard':
      return orNull(v.target, num) &&
        orNull(v.rounds, (r) => int(r, CARD_BOUNDS.roundsMin)) &&
        direction(v.direction) &&
        num(v.start) &&
        typeof v.negatives === 'boolean' &&
        isSource(v.source)
        ? (v as unknown as CalculatorJson)
        : null;
    case 'sheet':
      return direction(v.direction) && list(v.categories, isCategory, 60) && (v.categories as unknown[]).length > 0
        ? (v as unknown as CalculatorJson)
        : null;
    case 'teams':
      return orNull(v.target, num) &&
        orNull(v.turnSeconds, (n) => int(n, CARD_BOUNDS.turnSecondsMin)) &&
        isSource(v.source)
        ? (v as unknown as CalculatorJson)
        : null;
    case 'none':
      return str(v.why) && orNull(v.source, isSource) ? (v as unknown as CalculatorJson) : null;
    case 'needs-custom':
      return str(v.reason) && orNull(v.source, isSource) ? (v as unknown as CalculatorJson) : null;
    default:
      return null;
  }
}

/** The JSON text as a value, or undefined for text that isn't JSON. */
function parse(body: string): unknown {
  try {
    return JSON.parse(body);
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

// Adapters: the data as the components already read it.

/**
 * The setup card the page reads, from a stored one. The rulebook decides who
 * starts: a line that says so has its page chip; for a card with none the
 * game's own last step is the link to the first-player picker (withPickFirst).
 */
export function setupCardOf(json: SetupCardJson): SetupCard {
  const card: SetupCard = {
    counts: json.counts,
    tags: {},
    ...(json.levels ? { levels: true } : {}),
    lines: (players, experienced = false) =>
      json.lines
        .filter(
          (l) =>
            (l.counts === null || l.counts.includes(players)) &&
            (l.level === null || (l.level === 'experienced') === experienced),
        )
        .map((l): SetupLine => ({
          id: l.id,
          text: l.text as SetupText,
          ...(l.page === null ? {} : { page: l.page }),
          ...(l.quote === null ? {} : { quote: l.quote }),
        })),
  };
  return json.lines.some((l) => l.starts) ? card : withPickFirst(card);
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
export interface HowtoLine {
  id: string;
  section: HowtoSection;
  text: string;
  /** The line is for some counts only, so its `**n**` numbers are blue. */
  counted: boolean;
  page?: number;
  quote?: string;
}

/**
 * The lines the How to play card shows for `players` (null when no count is
 * picked). A line for some counts shows only at one of them, its changing
 * numbers blue; with no count picked every line shows, one for some counts
 * saying which ("For 2 or 3 players: ") with no blue. A line for one level shows only at that level (`experienced`).
 */
export function howtoLinesOf(json: HowtoJson, players: number | null, experienced = false): HowtoLine[] {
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
        ...(l.page === null ? {} : { page: l.page }),
        ...(l.quote === null ? {} : { quote: l.quote }),
      };
    });
}

/** The Scoring Rules lines the page reads, from a stored card; a rule for some counts says which. */
export const ruleLinesOf = (json: ScoringJson): RuleLine[] =>
  json.rules.map((r) => ({
    text: r.counts === null ? plainRule(r.text) : `${forCounts(r.counts)}${r.text}`,
    ...(r.page === null ? {} : { page: r.page }),
    ...(r.quote === null ? {} : { quote: r.quote }),
  }));

/** The players a calculator seats: the setup card's counts, else two to six. */
export function seatsOf(setup: SetupCardJson | undefined): { min: number; max: number } {
  return setup ? { min: Math.min(...setup.counts), max: Math.max(...setup.counts) } : { min: 2, max: 6 };
}

/**
 * The teams calculator's rules as the team pad reads them: two teams, a turn
 * on the table timer (the card's `turnSeconds`, else a minute), points one
 * at a time, three turns each. The pad's own switches stay the table's.
 */
export function teamRulesOf(
  json: Extract<CalculatorJson, { type: 'teams' }>,
  name: string,
  rules: readonly RuleLine[],
): TeamGameRules {
  return {
    name,
    unit: 'points',
    seconds: json.turnSeconds ?? 60,
    turns: 3,
    turnsLabel: 'Turns each',
    kinds: [{ id: 'points', label: 'Points', note: '1 point each', points: 1, to: 'self' }],
    rules,
  };
}
