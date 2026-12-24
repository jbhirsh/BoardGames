/**
 * Coded score pads at /score/<slug>, for screens no card draws: 7 Wonders, Ticket to Ride,
 * Dominion, Dungeon Crawler Carl. New pads need a scoring module and component (ScoreCalculatorPage
 * picks by `kind`). Others use approved cards (data/gameCards.ts).
 */

import type { Cites } from './setupTypes';

/** Which pad a game has. */
export type ScorePad =
  | { kind: 'seven-wonders' }
  | { kind: 'ticket-to-ride' }
  | { kind: 'dominion' }
  | { kind: 'campaign'; game: CampaignGameId };

/** The games a campaign sheet is kept for: the game's slug in the collection (data/campaignSheet.ts). */
export type CampaignGameId = 'dungeon-crawler-carl-unstoppable';

/** Where a point goes: the playing team, the other, or nowhere (two-player skip). */
type PointTo = 'self' | 'other' | 'minus';

/** One kind of point a turn can bring, with a stepper on the pad. */
interface PointKind {
  id: string;
  label: string;
  /** What one is worth, in words, under the label. */
  note: string;
  points: number;
  to: PointTo;
}

/** A Scoring Rules line with its PDF page, if any. */
export interface RuleLine extends Cites {
  text: string;
  /** How this line ends the game; absent if not an ending. */
  outcome?: 'win' | 'lose' | 'neither' | null;
}

/** What a team's total is called, from `from` up: Poetry for Neanderthals' ratings (p. 2). */
export interface Band {
  from: number;
  name: string;
}

/** A team game's pad: what a turn scores, how long it is, and what the page says. */
export interface TeamGameRules {
  name: string;
  /** What is counted: points, or Caroling Charades' cards. */
  unit: 'points' | 'cards';
  /** A turn's length on the timer, in seconds. */
  seconds: number;
  /** Each team's turns, to start with (the pad lets the table change it). */
  turns: number;
  /** What the turns each are called in the setup. */
  turnsLabel: string;
  kinds: readonly PointKind[];
  rules: readonly RuleLine[];
  /** Only Poetry: its two teams' own names (Team Glad and Team Mad); the others' are Team 1 and Team 2. */
  teamNames?: readonly [string, string];
  /** Only Poetry: its two-player way to play (p. 2), one team on one slate. */
  twoPlayer?: { kinds: readonly PointKind[]; rules: readonly RuleLine[]; turnsLabel: string };
  /** Only Poetry: the ratings by total (p. 2), for two players and for the winning team. */
  bands?: readonly Band[];
}

/** A category game's pad: who plays, the categories to win one of each, and what the page says. */
export interface CategoryGameRules {
  name: string;
  minPlayers: number;
  maxPlayers: number;
  /** The categories a player takes one card from; taking one from each wins. */
  categories: readonly string[];
  /** Scoring rules for this count, one per line with page. **Starred** numbers draw blue. */
  rules: (players: number) => readonly RuleLine[];
}

/** Every pad in code, by the game's slug: its path after /score/. */
const PADS: ReadonlyMap<string, ScorePad> = new Map<string, ScorePad>([
  ['7-wonders', { kind: 'seven-wonders' }],
  ['ticket-to-ride', { kind: 'ticket-to-ride' }],
  ['dominion', { kind: 'dominion' }],
  ['dungeon-crawler-carl-unstoppable', { kind: 'campaign', game: 'dungeon-crawler-carl-unstoppable' }],
]);

/** The pad in code for a game, if it has one: a game inside one (`part`) has none. */
export function scorePadFor(slug: string | undefined, part?: string): ScorePad | undefined {
  // A missing slug (a route without one) keys as "undefined", which no pad has.
  return part ? undefined : PADS.get(String(slug));
}

/**
 * A rulebook tab whose game's pad opens set for it: Europe's tab opens
 * Ticket to Ride's on the Europe map.
 */
const TAB_CHOICES: Readonly<Record<string, string>> = { 'ticket-to-ride/europe': '?map=europe' };

/**
 * A rules tab's Score link among coded pads: the game's, shared by tabs (Intrigue uses Dominion's).
 * Preset where possible (TAB_CHOICES); null if none.
 */
export function scorePadLink(slug: string, part?: string): string | null {
  return PADS.has(slug) ? `/score/${slug}${TAB_CHOICES[`${slug}/${part}`] ?? ''}` : null;
}

/** The games with a pad in code, for the tests that check each is a real game. */
export const SCORE_PAD_KEYS: readonly string[] = [...PADS.keys()];
