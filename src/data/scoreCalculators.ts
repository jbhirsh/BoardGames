/**
 * The score pads written in code, at /score/<slug>: the ones whose screens no
 * stored card can draw. Each is this entry plus a pure scoring module in
 * src/utils, with its Scoring Rules from the approved card:
 *   - 7 Wonders: a player at a time, then a sheet (utils/sevenWonders.ts).
 *   - Ticket to Ride (the US map and Europe) and Dominion (with Intrigue):
 *     the same, counting what's on the table at the end
 *     (utils/ticketToRide.ts, utils/dominion.ts).
 *   - Dungeon Crawler Carl: a campaign sheet, kept from session to session
 *     (utils/campaignSheet.ts, with data/campaignSheet.ts).
 * A new pad needs its scoring and a component too
 * (components/ScoreCalculatorPage.tsx picks one by `kind`). Every other
 * game's Score Calculator is the card the owner approved (data/gameCards.ts);
 * the shapes those share with the pads are here too.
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

/** Where a point of a kind goes: to the team playing, to the other team, or off the slate (a skipped card, two players). */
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

/** A line of the Scoring Rules card, with the rulebook page it comes from (the PDF's own number) where there is one. */
export interface RuleLine extends Cites {
  text: string;
  /** How the game ends by this line (win, lose, or just ends); absent for a line that is not an ending. */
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
  /**
   * The scoring the pad applies for this many players, a line a rule with its
   * rulebook page, in the Scoring Rules card. A **number** between stars is
   * drawn blue, as the setup card's are.
   */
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
 * Where a rules tab's Score link goes among the pads in code: its game's,
 * which every tab shares (Dominion's Intrigue scores on Dominion's), set for
 * the tab where it can be (TAB_CHOICES); null when the game has none.
 */
export function scorePadLink(slug: string, part?: string): string | null {
  return PADS.has(slug) ? `/score/${slug}${TAB_CHOICES[`${slug}/${part}`] ?? ''}` : null;
}

/** The games with a pad in code, for the tests that check each is a real game. */
export const SCORE_PAD_KEYS: readonly string[] = [...PADS.keys()];
