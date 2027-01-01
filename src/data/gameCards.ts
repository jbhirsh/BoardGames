/**
 * Stored game cards (#517, game_cards), readers and adapters. Drafted by api/_lib/cardDraft.ts, owner-approved per
 * part, in the `approvedCards` answer. Kinds: setup (SetupCardJson), scoring (ScoringJson), calculator
 * (CalculatorJson). Lines cite up to ten server-verified `sources` (`book` 1 is own; cardBooks). `{ n }` varies by
 * count; `{ pick }` opens the picker. Readers return null on bad shapes.
 */
import { numbersPlain } from './lineMarks';
import { withPickFirst } from './setupLines';
import type { RuleLine, TeamGameRules } from './scoreCalculators';
import type { Cite, Cites, SetupCard, SetupLine, SetupText } from './setupTypes';
import {
  CARD_BOUNDS,
  CARD_KINDS,
  CARD_LISTS,
  CARD_TEXT,
  HOWTO_SECTION_IDS,
  ROUND_NAMES,
  SOURCES_MAX,
  TURN_MAX,
  TURN_MIN,
  VALUE_DEPTH,
  partnerships,
  upgradeSources,
  type CardKind,
  type Source,
  type SetupFact,
  type SetupCardJson,
  type ScoringRuleJson,
  type HowtoSection,
  type HowtoJson,
  type ScoringJson,
  type SheetCategoryJson,
  type PointKindJson,
  type HandValue,
  type HandCondition,
  type HandTo,
  type HandRuleJson,
  type CalculatorJson,
} from '../../shared/cards';
import { must, present } from '../../shared/must.ts';

export { CARD_BOUNDS, CARD_KINDS, TURN_MIN, TURN_MAX };
export type {
  CardKind,
  Source,
  SetupFact,
  SetupCardJson,
  HowtoJson,
  ScoringJson,
  SheetCategoryJson,
  PointKindJson,
  HandValue,
  HandCondition,
  HandTo,
  HandRuleJson,
  CalculatorJson,
};

/** The sections of a How to play card, in the order they show, with the title each has. */
export const HOWTO_SECTIONS = [
  { key: 'goal', title: 'Goal' },
  { key: 'turn', title: 'A turn' },
  { key: 'forget', title: 'Don\u2019t forget' },
  { key: 'first', title: 'First game' },
] as const satisfies readonly { key: (typeof HOWTO_SECTION_IDS)[number]; title: string }[];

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
const str = (v: unknown, max: number = CARD_TEXT.text): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max;
const int = (v: unknown, min = 0): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= CARD_BOUNDS.intMax;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const list = (v: unknown, ok: (x: unknown) => boolean, max: number = CARD_LISTS.lines): boolean =>
  Array.isArray(v) && v.length <= max && v.every(ok);
const orNull = (v: unknown, ok: (x: unknown) => boolean): boolean => v === null || ok(v);
const optional = (v: unknown, ok: (x: unknown) => boolean): boolean => v === undefined || ok(v);

const isSource = (v: unknown): boolean =>
  obj(v) &&
  int(v.book, 1) &&
  int(v.page, 1) &&
  (v.endPage === undefined || v.endPage === v.page + 1) &&
  str(v.quote, CARD_TEXT.quote);
/** A line's sources: none (a line the owner wrote), or up to ten, each whole. */
const isCited = (v: unknown): boolean => obj(v) && list(v.sources, isSource, SOURCES_MAX);
/** A calculator's or sheet box's sources: at least one. */
const isCitedOnce = (v: unknown): boolean => isCited(v) && (v as { sources: unknown[] }).sources.length > 0;
const direction = (v: unknown): boolean => v === 'high' || v === 'low';

const isLine = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, CARD_TEXT.id) &&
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
  optional(v.turnSeconds, (n) => int(n, TURN_MIN) && n <= TURN_MAX) &&
  optional(v.teamNames, (n) => list(n, (name) => str(name, CARD_TEXT.label), 2) && (n as unknown[]).length === 2) &&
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
  str(r.id, CARD_TEXT.id) &&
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
  str(l.id, CARD_TEXT.id) &&
  HOWTO_SECTIONS.some((s) => s.key === l.section) &&
  str(l.text) &&
  isCited(l) &&
  orNull(l.counts, (c) => list(c, (n) => int(n, 1), CARD_BOUNDS.countsMax)) &&
  orNull(l.level, (x) => x === 'new' || x === 'experienced') &&
  (l.phase === undefined || orNull(l.phase, (p) => str(p, CARD_TEXT.phase)));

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
  str(v.id, CARD_TEXT.id) &&
  str(v.label, CARD_TEXT.label) &&
  isCitedOnce(v) &&
  orNull(v.rate, (r) => obj(r) && int(r.count, CARD_BOUNDS.rateCountMin) && int(r.points, CARD_BOUNDS.ratePointsMin)) &&
  orNull(v.held, (n) => int(n, 1)) &&
  !(v.rate !== null && v.held !== null);

const isKind = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, CARD_TEXT.id) &&
  isCited(v) &&
  str(v.label, CARD_TEXT.label) &&
  (v.note === '' || str(v.note, CARD_TEXT.note)) &&
  int(v.points, 1) &&
  (v.to === 'self' || v.to === 'other' || v.to === 'minus');

const isBand = (v: unknown): boolean => obj(v) && int(v.from) && str(v.name, CARD_TEXT.label);
const bands = (v: unknown): boolean => orNull(v, (b) => list(b, isBand, CARD_LISTS.bands));
const kinds = (v: unknown): boolean => list(v, isKind, CARD_LISTS.kinds) && (v as unknown[]).length > 0;

const MAX_COUNT = CARD_BOUNDS.countsMax;
const isPlayersTarget = (v: unknown): boolean => obj(v) && int(v.players, 1) && int(v.target, 1);

function isValue(v: unknown, depth = VALUE_DEPTH): boolean {
  if (num(v)) return Number.isInteger(v) && Math.abs(v) <= CARD_BOUNDS.intMax;
  if (!obj(v) || depth === 0) return false;
  if ('in' in v) return str(v.in, CARD_TEXT.id);
  if ('sum' in v)
    return (
      str(v.sum, CARD_TEXT.id) &&
      (v.where === undefined || list(v.where, (c) => isCondition(c, depth - 1), CARD_LISTS.conditions))
    );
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
  v === 'self' || v === 'other' || (obj(v) && (str(v.pick, CARD_TEXT.id) || str(v.otherThan, CARD_TEXT.id)));
const isInput = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, CARD_TEXT.id) &&
  (v.kind === 'pick' || v.kind === 'number' || v.kind === 'tick') &&
  str(v.label, CARD_TEXT.label) &&
  (v.per === 'hand' || v.per === 'seat') &&
  int(v.min) &&
  int(v.max) &&
  v.max >= v.min &&
  optional(v.total, (n) => int(n, 1)) &&
  optional(v.buttons, (b) => typeof b === 'boolean');
const isHandRule = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, CARD_TEXT.id) &&
  isCited(v) &&
  (v.for === 'hand' || v.for === 'seat' || v.for === 'side') &&
  list(v.when, (c) => isCondition(c), CARD_LISTS.conditions) &&
  list(v.give, (g) => obj(g) && isTo(g.to) && isValue(g.points), CARD_LISTS.gives) &&
  list(v.counters, (c) => obj(c) && str(c.id, CARD_TEXT.id) && isValue(c.add), CARD_LISTS.counters);
const isHandCounter = (v: unknown): boolean =>
  obj(v) &&
  str(v.id, CARD_TEXT.id) &&
  str(v.label, CARD_TEXT.label) &&
  int(v.at, 2) &&
  int(v.points, CARD_BOUNDS.ratePointsMin);

/** A calculator's fields, checked by its type. */
const CALCULATOR_CHECKS: Partial<Record<string, (v: Record<string, unknown>) => unknown>> = {
  scoreboard: (v) =>
    orNull(v.target, num) &&
    orNull(v.targetByCount, (t) => list(t, isPlayersTarget, MAX_COUNT)) &&
    (v.tokens === null || v.tokens === 'heart') &&
    orNull(v.rounds, (r) => int(r, CARD_BOUNDS.roundsMin)) &&
    direction(v.direction) &&
    num(v.start) &&
    typeof v.negatives === 'boolean' &&
    optional(v.roundName, (n) => (ROUND_NAMES as readonly unknown[]).includes(n)) &&
    optional(v.wentOut, (b) => typeof b === 'boolean') &&
    optional(v.handTotal, (t) => obj(t) && int(t.points, 1) && typeof t.moon === 'boolean') &&
    isCitedOnce(v),
  sheet: (v) =>
    direction(v.direction) &&
    list(v.categories, isCategory, CARD_LISTS.sheetBoxes) &&
    (v.categories as unknown[]).length > 0,
  teams: (v) =>
    orNull(v.target, num) &&
    orNull(v.turnSeconds, (n) => int(n, CARD_BOUNDS.turnSecondsMin)) &&
    (v.unit === 'points' || v.unit === 'cards') &&
    int(v.turns, 1) &&
    str(v.turnsLabel, CARD_TEXT.short) &&
    kinds(v.kinds) &&
    orNull(v.names, (n) => list(n, (x) => str(x, CARD_TEXT.short)) && (n as unknown[]).length === 2) &&
    bands(v.bands) &&
    orNull(v.twoPlayer, (t) => obj(t) && kinds(t.kinds) && str(t.turnsLabel, CARD_TEXT.short) && bands(t.bands)) &&
    isCitedOnce(v),
  categories: (v) =>
    list(v.categories, (c) => str(c, CARD_TEXT.short), CARD_LISTS.categories) &&
    (v.categories as unknown[]).length >= 2 &&
    int(v.minPlayers, 1) &&
    int(v.maxPlayers, 1) &&
    v.maxPlayers >= v.minPlayers &&
    v.maxPlayers <= MAX_COUNT &&
    isCitedOnce(v),
  hands: (v) =>
    list(v.sides, (x) => str(x, CARD_TEXT.short)) &&
    (v.sides as unknown[]).length === 2 &&
    orNull(
      v.seats,
      (q) =>
        list(q, (t) => list(t, (n) => int(n, 1) && n <= MAX_COUNT, MAX_COUNT), 2) &&
        (q as unknown[]).length === 2 &&
        partnerships(q as [number[], number[]]),
    ) &&
    list(v.inputs, isInput, CARD_LISTS.inputs) &&
    list(v.rules, isHandRule, CARD_LISTS.handRules) &&
    (v.rules as unknown[]).length > 0 &&
    list(v.counters, isHandCounter, CARD_LISTS.counters) &&
    orNull(v.target, num) &&
    orNull(v.rounds, (r) => int(r, CARD_BOUNDS.roundsMin)) &&
    direction(v.direction) &&
    isCitedOnce(v),
  none: (v) => str(v.why) && isCited(v),
  'needs-custom': (v) => str(v.reason) && isCited(v),
};

function readCalculator(v: unknown): CalculatorJson | null {
  if (!obj(v) || typeof v.type !== 'string') return null;
  return CALCULATOR_CHECKS[v.type]?.(v) ? (v as unknown as CalculatorJson) : null;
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
  const saved = timerNameOf(cards, slug, part);
  if (saved === undefined) return undefined;
  return saved === slug ? `/timer/${slug}` : `/timer/${slug}?game=${part}`;
}

/** What a tab's timer is saved under: the tab's own when its card sets a length, else the game's. */
export function timerNameOf(
  cards: ReadonlyMap<string, GameCards> | undefined,
  slug: string,
  part?: string,
): string | undefined {
  if (tableFactsOf(cards, slug, part).turnSeconds === undefined) return undefined;
  const own = part && cards?.get(`${slug}.${part}`)?.setup?.turnSeconds !== undefined;
  return own ? `${slug}.${part}` : slug;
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
  l.counts === null || all.every((n) => present(l.counts).includes(n));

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

/** A setup line's pieces with `{ n }` and `**5**` as plain words, and its pick words kept. */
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
 * opens the picker, unless a `{ pick }` line does. Blue only for count-varying numbers. `tab` is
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

/**
 * "For 2 players: ", "For 2 or 3 players: ", "For 2, 3 or 4 players: ", "For 4 to 12 players: ": which counts a rule
 * is for. Four or more in a row are said as a range.
 */
export function forCounts(counts: readonly number[]): string {
  const first = must(counts[0]);
  const last = must(counts.at(-1));
  const rest = counts.slice(0, -1);
  const range = counts.length >= 4 && last - first === counts.length - 1;
  const listed = rest.length === 0 ? String(last) : `${rest.join(', ')} or ${last}`;
  const who = range ? `${first} to ${last}` : listed;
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
      // A turn line's step, or a Don't forget line's topic.
      phase: l.section === 'turn' || l.section === 'forget' ? (l.phase ?? null) : null,
      ...citesOf(l.sources, books),
    }));
}

/** The fewest Don't forget lines that show as topics. */
const TOPICS_FROM = 6;

/**
 * Whether Don't forget shows as topics: the whole card has six or more of its lines, each with one. The player and level
 * picked don't change that.
 */
export function hasTopics(json: HowtoJson): boolean {
  const lines = json.lines.filter((l) => l.section === 'forget');
  return lines.length >= TOPICS_FROM && lines.every((l) => l.phase);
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
  return { counts, differ: counts.some((n) => at(n) !== at(must(counts[0]))) };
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
