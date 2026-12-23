// The shapes of a game's drafted cards as they are stored in `game_cards.body` (#517), with what a
// draft comes to. Types and two constants only, so cardDraft.ts (which drafts them) and cardBacks.ts
// (which holds their quotes to their lines) both read them without importing each other.

/** The parts of a game's card, as `game_cards.kind` names them (a test holds the two equal). */
export const DRAFT_KINDS = ['setup', 'scoring', 'calculator', 'howto'] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

/** Where in the rulebooks a line comes from: the book (1 is the game's own), the page and the words. */
export interface Source {
  book: number;
  page: number;
  /** Set only for a quote cut by a page break: the page after `page`, where it ends. */
  endPage?: number;
  quote: string;
}

/** A line's or calculator's sources: up to six places in the rulebooks, none for a line the owner wrote. */
export interface Cited {
  sources: Source[];
}

/** A setup line's words: plain text, or a number that changes with the count (drawn in blue). */
export type SetupText = (string | { n: string })[];

export interface SetupLineCard extends Cited {
  id: string;
  text: SetupText;
  /** The player counts the line is for; null for every count. */
  counts: number[] | null;
  /** New players or Experienced; null for both. */
  level: 'new' | 'experienced' | null;
  /** The line that names who starts (the rulebook says), which carries its page chip; no line has it when the rulebook doesn't say. */
  starts: boolean;
}

export interface SetupCardBody {
  counts: number[];
  /** Whether any line is for one level only (the card has a New players / Experienced choice). */
  levels: boolean;
  lines: SetupLineCard[];
}

/**
 * A scoring rule; `text` marks a number in blue with `**n**` only in a rule
 * that is for some player counts (`counts`, null for every count), the number
 * the player picker changes. `outcome` says the rule is a way the game ends: the players win, lose, or it just ends (`end`, before it, was the one such line).
 */
export interface RuleCard extends Cited {
  id: string;
  text: string;
  counts: number[] | null;
  outcome?: 'win' | 'lose' | 'neither' | null;
  end?: boolean;
}

export interface ScoringCardBody {
  rules: RuleCard[];
}

/** A category of a score sheet; `rate` (count × points) when every `count` of it scores `points`, else a number the player types. */
export interface CategoryCard extends Cited {
  id: string;
  label: string;
  rate: { count: number; points: number } | null;
  /** A box the player counts held (tokens, say), instead of a rate; null for a rate or a typed number. */
  held: number | null;
}

/** The one kind of point a team turn brings when the rulebook names no kinds: no source. */
export interface PlainPointKind {
  id: string;
  label: string;
  note: string;
  points: number;
  to: 'self';
  sources: [];
}

/** A kind of point a team game's turn brings, cited from the rulebook. */
export interface PointKindCard extends Cited {
  id: string;
  label: string;
  note: string;
  points: number;
  to: 'self' | 'other' | 'minus';
}

/** A hand rule or counter of a `hands` calculator, as the page reads it (its value and condition trees as Claude wrote them in JSON). */
export interface HandRuleCard extends Cited {
  id: string;
  for: 'hand' | 'seat' | 'side';
  when: unknown[];
  give: unknown[];
  counters: unknown[];
}

export type CalculatorBody =
  | {
      type: 'scoreboard';
      /** The score that ends the game (or wins it), null for none. */
      target: number | null;
      /** A fixed number of rounds, null for none. */
      rounds: number | null;
      /** high: the highest total wins; low: the lowest. */
      direction: 'high' | 'low';
      start: number;
      negatives: boolean;
      /** The target for each player count, when the rulebook gives one for some counts; null for one target. */
      targetByCount: { players: number; target: number }[] | null;
      /** Generate never drafts the heart look: the owner sets it. */
      tokens: null;
      sources: Source[];
    }
  | { type: 'sheet'; direction: 'high' | 'low'; categories: CategoryCard[] }
  | {
      type: 'teams';
      target: number | null;
      turnSeconds: number | null;
      /** What is counted: points, or cards. */
      unit: 'points' | 'cards';
      turns: number;
      turnsLabel: string;
      kinds: (PointKindCard | PlainPointKind)[];
      names: [string, string] | null;
      bands: { from: number; name: string }[] | null;
      /** Generate never drafts a two-player way to play: the owner adds it. */
      twoPlayer: null;
      sources: Source[];
    }
  | { type: 'categories'; categories: string[]; minPlayers: number; maxPlayers: number; sources: Source[] }
  | {
      type: 'hands';
      sides: [string, string];
      seats: [number[], number[]] | null;
      inputs: {
        id: string;
        kind: 'pick' | 'number' | 'tick';
        label: string;
        per: 'hand' | 'seat';
        min: number;
        max: number;
      }[];
      rules: HandRuleCard[];
      counters: { id: string; label: string; at: number; points: number }[];
      target: number | null;
      rounds: number | null;
      direction: 'high' | 'low';
      sources: Source[];
    }
  | { type: 'none'; why: string; sources: Source[] }
  | { type: 'needs-custom'; reason: string; sources: Source[] };

/** The sections of a How to play card, in the order they show. */
export const HOWTO_SECTIONS = ['goal', 'turn', 'forget', 'first'] as const;
type HowtoSection = (typeof HOWTO_SECTIONS)[number];

/** A line of the How to play card: plain text, `counts` null for every player count (a `**n**` number is blue only in a line for some counts). */
export interface HowtoLineCard extends Cited {
  id: string;
  section: HowtoSection;
  text: string;
  counts: number[] | null;
  /** New players or Experienced, for a line the rulebook gives to one of those two ways of playing; null for both. */
  level: 'new' | 'experienced' | null;
  /** The phase of a round a turn line is in, as the rulebook names it ("Upkeep"); null for a line in none or outside A turn. */
  phase: string | null;
}

export interface HowtoCardBody {
  lines: HowtoLineCard[];
}

/** A line of a draft that was left out, and why (shown to the owner under its part). */
export interface Dropped {
  kind: DraftKind;
  text: string;
  reason: string;
}

/** What a draft comes to: the parts it could store, what it dropped, and the parts with nothing left. */
export interface Drafted {
  cards: {
    setup?: SetupCardBody;
    scoring?: ScoringCardBody;
    calculator?: CalculatorBody;
    howto?: HowtoCardBody;
  };
  unsourced: Dropped[];
  /** Asked for, but with nothing sourced to store. */
  missing: DraftKind[];
}
