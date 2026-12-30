// The shapes of drafted cards in `game_cards.body` (#517), narrowed from the stored ones (shared/cards.ts). Types and
// constants, so cardDraft.ts and cardBacks.ts read them without importing each other.

import {
  CARD_KINDS,
  HOWTO_SECTION_IDS,
  TURN_MAX,
  TURN_MIN,
  type CardKind,
  type Cited,
  type HowtoSection,
  type PointKindJson,
  type ScoringRuleJson,
  type SetupFact,
  type SheetCategoryJson,
  type Source,
} from '../../shared/cards.ts';

export { CARD_KINDS as DRAFT_KINDS, HOWTO_SECTION_IDS as HOWTO_SECTIONS, TURN_MAX, TURN_MIN };
export type DraftKind = CardKind;
export type { Cited, SetupFact, Source };
export type RuleCard = ScoringRuleJson;
export type CategoryCard = SheetCategoryJson;
export type PointKindCard = PointKindJson;

/** A setup line's words: plain text, or a number that changes with the count (drawn in blue). */
export type SetupText = (string | { n: string })[];

export interface SetupLineCard extends Cited {
  id: string;
  text: SetupText;
  /** The player counts the line is for; null for every count. */
  counts: number[] | null;
  /** New players or Experienced; null for both. */
  level: 'new' | 'experienced' | null;
  /** The line naming who starts, with its page chip; none when the rulebook doesn't say. */
  starts: boolean;
}

export interface SetupCardBody {
  counts: number[];
  /** Whether any line is for one level only (the card has a New players / Experienced choice). */
  levels: boolean;
  lines: SetupLineCard[];
  /** The rules fix who goes first. */
  starter?: SetupFact;
  /** The game can be played in teams. */
  teams?: true;
  /** Two teams take turns on a timer. */
  teamTimer?: true;
  turnSeconds?: number;
  teamNames?: [string, string];
  /** The rules name the first of `teamNames` to start, leaving one of its players to pick. */
  startingTeam?: SetupFact;
}

export interface ScoringCardBody {
  rules: RuleCard[];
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

/** A `hands` calculator's rule or counter; value and condition trees are Claude's JSON. */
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

/** A How to play line; `counts` null for all players (`**n**` blue only otherwise). */
export interface HowtoLineCard extends Cited {
  id: string;
  section: HowtoSection;
  text: string;
  counts: number[] | null;
  /** New players or Experienced, for lines the rulebook gives one; null for both. */
  level: 'new' | 'experienced' | null;
  /** A turn line's round phase, as the rulebook names it, or a forgotten rule's topic; null otherwise. */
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
