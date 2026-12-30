// The setup and score cards' limits and stored shapes (#517), written once. The API drafts and saves cards by them, and
// the page reads cards by them. It imports nothing, so both sides and Node's own TypeScript loading can take it.

/** The parts of a game's card, as `game_cards.kind` names them (a test holds the schema's equal). */
export const CARD_KINDS = ['setup', 'scoring', 'calculator', 'howto'] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** Bounds on a stored card's numbers and lists. */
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

/** The longest each piece of a card's text may be, in characters. */
export const CARD_TEXT = {
  id: 60,
  /** A rule, a fact or a line of How to play. */
  text: 600,
  /** A name: a box, a team, a rating, a kind of point, an input, a counter. */
  label: 80,
  /** A kind of point's note. */
  note: 120,
  /** A turn line's round phase, or a forgotten rule's topic. */
  phase: 40,
  /** A side, a category to take from, or what the turns are called. */
  short: 40,
  quote: 1200,
} as const;

/** The most entries each of a card's lists may hold. */
export const CARD_LISTS = {
  lines: 200,
  sheetBoxes: 60,
  kinds: 12,
  bands: 12,
  categories: 8,
  inputs: 8,
  handRules: 20,
  conditions: 6,
  gives: 4,
  counters: 4,
} as const;

/** The most sources one line or calculator cites. */
export const SOURCES_MAX = 10;
/** A turn on the timer, in seconds. */
export const TURN_MIN = 5;
export const TURN_MAX = 600;
/** How deep a hand's value and condition trees go, so stored text can't recurse forever. */
export const VALUE_DEPTH = 5;
/** What a scoreboard may call a round. */
export const ROUND_NAMES = ['Round', 'Hand', 'Hole'] as const;
/** The sections of a How to play card, in the order they show. */
export const HOWTO_SECTION_IDS = ['goal', 'turn', 'forget', 'first'] as const;

/** Hands: four players in two partnerships, two per side, seats 1 to 4 once each. */
export const partnerships = (sides: [number[], number[]]) =>
  sides[0].length === 2 && [...sides[0], ...sides[1]].sort().join() === '1,2,3,4';

const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The card with old single sources (`book`, `page`, `quote`, or `source`, #594) turned into `sources` lists, at every
 * depth. Both sides read through it, so no migration.
 */
export function upgradeSources(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(upgradeSources);
  if (!plain(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === 'source') out.sources = x === null ? [] : [x];
    else if (k === 'sources') out[k] = x;
    else if (k !== 'book' && k !== 'page' && k !== 'quote') out[k] = upgradeSources(x);
  }
  if ('book' in v && 'page' in v && 'quote' in v && !('sources' in v)) {
    out.sources = v.book === null ? [] : [{ book: v.book, page: v.page, quote: v.quote }];
  }
  return out;
}

/** A line's rulebook source: book (1 is own), page, quoted words. */
export interface Source {
  book: number;
  page: number;
  /** Set only for a quote cut by a page break (#594): the page after `page`, where it ends. */
  endPage?: number;
  quote: string;
}

/**
 * A line's sources: up to ten (#594). Owner-written lines (#517 edit mode) have none, so no chip or quote.
 */
export interface Cited {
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

export interface ScoringRuleJson extends Cited {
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

export type HowtoSection = (typeof HOWTO_SECTION_IDS)[number];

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
   * A turn line's round phase, its heading, or a forgotten rule's topic. Null or absent (older drafts) for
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
