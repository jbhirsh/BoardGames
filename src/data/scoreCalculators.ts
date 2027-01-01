/**
 * Coded score pads at /score/<slug>, for screens no card draws.
 * Each is a description in data/pads.ts, so a new game needs only that. Dungeon Crawler Carl's
 * campaign sheet and Azul's walls are the exceptions.
 * Other games use approved cards (data/gameCards.ts).
 */

import {
  ARKHAM,
  AZUL,
  CATAN,
  CATAN_5_6,
  CATAN_CITIES_AND_KNIGHTS,
  DOMINION,
  DUEL,
  SEVEN_WONDERS,
  TACO_VS_BURRITO,
  TICKET_TO_RIDE,
  type CodedPadSpec,
  type LiveSpec,
} from './pads';
import type { Cites } from './setupTypes';

/** Which pad a game has. */
export type ScorePad =
  | { kind: 'campaign'; game: CampaignGameId }
  | { kind: 'pad'; spec: CodedPadSpec }
  | { kind: 'live'; spec: LiveSpec }
  | { kind: 'azul'; spec: typeof AZUL };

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
  /** The game inside this one whose rulebook its page is in, when not the page's own. */
  part?: string;
}

/** What a team's total is called, from `from` up: Poetry for Neanderthals' ratings (p. 2). */
export interface Band {
  from: number;
  name: string;
}

/** The points the team going second starts with, a rule no stored teams card has a field for. */
export const HEAD_STARTS: Readonly<Record<string, number>> = { wavelength: 1 };
/**
 * Games played in rounds through one deck, by slug, with each round's name. Teams take as many turns as a round needs,
 * so they have no set turns each. No stored teams card has a field for it.
 */
export const PHASES: Readonly<Record<string, readonly string[]>> = {
  monikers: ['Say anything', 'One word', 'Charades'],
};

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
  /** The total that ends the game (Wavelength's 10), in place of a set number of turns. */
  target?: number;
  /** What the team that goes second starts with (Wavelength's 1). */
  secondStart?: number;
  /** The rounds of a game played in them (PHASES), in place of a set number of turns. */
  phases?: readonly string[];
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

/** Every pad in code, by its path after /score/: the game's slug, with a part's after a slash. */
const PADS: ReadonlyMap<string, ScorePad> = new Map<string, ScorePad>([
  ['7-wonders', { kind: 'pad', spec: SEVEN_WONDERS }],
  ['ticket-to-ride', { kind: 'pad', spec: TICKET_TO_RIDE }],
  ['dominion', { kind: 'pad', spec: DOMINION }],
  ['dungeon-crawler-carl-unstoppable', { kind: 'campaign', game: 'dungeon-crawler-carl-unstoppable' }],
  ['azul', { kind: 'azul', spec: AZUL }],
  ['arkham-horror-remastered', { kind: 'pad', spec: ARKHAM }],
  ['7-wonders/7-wonders-duel', { kind: 'pad', spec: DUEL }],
  ['taco-vs-burrito', { kind: 'pad', spec: TACO_VS_BURRITO }],
  ['catan', { kind: 'live', spec: CATAN }],
  ['catan/5-6-player-extension', { kind: 'live', spec: CATAN_5_6 }],
  ['catan/cities-and-knights', { kind: 'live', spec: CATAN_CITIES_AND_KNIGHTS }],
]);

/** A pad's place in `PADS`: its game's slug, then a part's after a slash. */
const padKey = (slug: string | undefined, part: string | undefined) => (part ? `${slug}/${part}` : String(slug));

/** The pad in code for a game, or for a game inside one, if it has one. */
export function scorePadFor(slug: string | undefined, part?: string): ScorePad | undefined {
  // A missing slug (a route without one) keys as "undefined", which no pad has.
  return PADS.get(padKey(slug, part));
}

/**
 * A rulebook tab whose game's pad opens set for it: Europe's tab opens
 * Ticket to Ride's on the Europe map.
 */
const TAB_CHOICES: Readonly<Record<string, string>> = { 'ticket-to-ride/europe': '?map=europe' };

/**
 * A rules tab's Score link among coded pads, or null if none.
 * The tab's own pad comes first (7 Wonders Duel), else the game's.
 * Tabs share the game's (Intrigue uses Dominion's), preset where possible (TAB_CHOICES).
 */
export function scorePadLink(slug: string, part?: string): string | null {
  const key = padKey(slug, part);
  if (part && PADS.has(key)) return `/score/${key}`;
  return PADS.has(slug) ? `/score/${slug}${TAB_CHOICES[`${slug}/${part}`] ?? ''}` : null;
}

/** The pads in code, by path, for the tests that check each is a real game's. */
export const SCORE_PAD_KEYS: readonly string[] = [...PADS.keys()];
