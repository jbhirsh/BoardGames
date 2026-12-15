/**
 * The score pads, at /score/<slug> for a game and /score/<slug>/<part> for
 * a game inside one (a deck's card games). Each pad is this data plus a
 * pure scoring module in src/utils:
 *   - 7 Wonders: a player at a time, then a sheet (utils/sevenWonders.ts).
 *   - Ticket to Ride (the US map and Europe) and Dominion (with Intrigue):
 *     the same, counting what's on the table at the end
 *     (utils/ticketToRide.ts, utils/dominion.ts).
 *   - The card games: a running score, round by round, to a target or for
 *     a set number of rounds (utils/cardGameScores.ts, with CARD_GAMES
 *     below).
 *   - Love Letter: favor tokens won a round at a time, to a count set by the
 *     players (utils/loveLetter.ts, with TOKEN_GAMES below).
 *   - Dungeon Crawler Carl: a campaign sheet, kept from session to session
 *     (utils/campaignSheet.ts, with data/campaignSheet.ts).
 *   - Taboo, Poetry for Neanderthals and Caroling Charades: two teams, a
 *     turn at a time, each with the table timer (utils/teamPad.ts, with
 *     TEAM_GAMES below).
 * A new pad needs its scoring and a component too
 * (components/ScoreCalculatorPage.tsx picks one by `kind`).
 */

/** The card games a round-by-round pad scores. */
export type CardGameId = 'uno' | 'rummy' | 'hearts' | 'golf' | 'spades' | 'euchre';

/** Which pad a game has. */
export type ScorePad =
  | { kind: 'seven-wonders' }
  | { kind: 'ticket-to-ride' }
  | { kind: 'dominion' }
  | { kind: 'rounds'; game: CardGameId }
  | { kind: 'tokens'; game: TokenGameId }
  | { kind: 'categories'; game: CategoryGameId }
  | { kind: 'campaign'; game: CampaignGameId }
  | { kind: 'teams'; game: TeamGameId };

/** The games a campaign sheet is kept for: the game's slug in the collection (data/campaignSheet.ts). */
export type CampaignGameId = 'dungeon-crawler-carl-unstoppable';

/** The games the team pad scores: the game's slug in the collection. */
export type TeamGameId = 'taboo' | 'poetry-for-neanderthals' | 'caroling-charades';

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
export interface RuleLine {
  text: string;
  /** The rulebook page; none for a rule the pad applies itself, which then has no chip. */
  page?: number;
  /** The rulebook's own words on that page, marked in the reader when the chip is tapped. */
  quote?: string;
}

/** A rule's sentences as lines of the Scoring Rules card, for the pads whose rule is one text. */
export const ruleLines = (rule: string): RuleLine[] => rule.split(/(?<=\.)\s+/).map((text) => ({ text }));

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

const POETRY_BANDS: readonly Band[] = [
  { from: 0, name: 'This Team Bad' },
  { from: 11, name: 'Team Is So-So At Make Words' },
  { from: 31, name: 'Team Have Much Big Brain' },
  { from: 50, name: 'A Stunning Evolutionary Exemplar' },
];

/**
 * The team games, scored as their rulebooks have them (the PDFs in Blob,
 * #384; page numbers are the PDF's own). Taboo p. 2 and Poetry pp. 1–2 are
 * the publishers'; Caroling Charades is The Game Room's own house sheet.
 * Applying Poetry's ratings to a team game is the pad's own addition: the
 * rulebook gives them for two players only.
 */
export const TEAM_GAMES: Record<TeamGameId, TeamGameRules> = {
  taboo: {
    name: 'Taboo',
    unit: 'points',
    seconds: 60,
    turns: 3,
    turnsLabel: 'Turns each',
    kinds: [
      { id: 'guessed', label: 'Cards guessed', note: '1 point each', points: 1, to: 'self' },
      { id: 'squeaked', label: 'Squeaked or skipped', note: '1 point to the other team each', points: 1, to: 'other' },
    ],
    rules: [
      { text: 'A guessed card is 1 point; squeaked or skipped is 1 to the other team', page: 2 },
      { text: 'Most points wins; a tie is one more turn each', page: 2 },
    ],
  },
  'poetry-for-neanderthals': {
    name: 'Poetry for Neanderthals',
    unit: 'points',
    seconds: 90,
    turns: 3,
    turnsLabel: 'Turns each',
    teamNames: ['Team Glad', 'Team Mad'],
    kinds: [
      { id: 'words', label: '1-point words', note: '1 point each', points: 1, to: 'self' },
      { id: 'phrases', label: '3-point phrases', note: '3 points each', points: 3, to: 'self' },
      { id: 'caught', label: 'NO! or skipped', note: '1 point to the other team each', points: 1, to: 'other' },
    ],
    rules: [
      { text: 'A 1-point word scores 1, a 3-point phrase scores 3', page: 1 },
      { text: 'NO! or skipped: 1 point to the other team', page: 1 },
      { text: 'Most points wins', page: 2 },
      { text: '10 or less: This Team Bad', page: 2 },
      { text: '11 to 30: Team Is So-So At Make Words', page: 2 },
      { text: '31 to 49: Team Have Much Big Brain', page: 2 },
      { text: '50 or more: A Stunning Evolutionary Exemplar', page: 2 },
    ],
    twoPlayer: {
      turnsLabel: 'Turns each as Poet',
      kinds: [
        { id: 'words', label: '1-point words', note: '1 point each', points: 1, to: 'self' },
        { id: 'phrases', label: '3-point phrases', note: '3 points each', points: 3, to: 'self' },
        { id: 'skipped', label: 'Skipped', note: '\u22121 point each', points: 1, to: 'minus' },
      ],
      rules: [
        { text: 'A 1-point word scores 1, a 3-point phrase scores 3', page: 1 },
        { text: 'A skipped card costs 1 point', page: 2 },
        { text: '10 or less: Player Bad', page: 2 },
        { text: '11 to 30: Player Is So-So At Make Words', page: 2 },
        { text: '31 to 49: Player Have Much Big Brain', page: 2 },
        { text: '50 or more: A Stunning Evolutionary Exemplar', page: 2 },
      ],
    },
    bands: POETRY_BANDS,
  },
  'caroling-charades': {
    name: 'Caroling Charades',
    unit: 'cards',
    seconds: 60,
    turns: 3,
    turnsLabel: 'Rounds',
    kinds: [{ id: 'carols', label: 'Carols guessed', note: '1 card each', points: 1, to: 'self' }],
    rules: [
      { text: 'A carol guessed is 1 point', page: 1 },
      { text: 'Most cards wins', page: 1 },
    ],
  },
};

/** The games a token pad scores. */
export type TokenGameId = 'love-letter';

/** A token game's pad: who plays, the tokens that win by player count, and what the page says. */
export interface TokenGameRules {
  name: string;
  minPlayers: number;
  maxPlayers: number;
  /** The tokens that win the game, by the number of players. */
  toWin: Readonly<Record<number, number>>;
  /** The scoring the pad applies, a line a rule with its rulebook page, in the Scoring Rules card. */
  rules: readonly RuleLine[];
}

/**
 * The token games, scored as their rulebooks have them (the PDFs in Blob,
 * #384; page numbers are the PDF's own).
 */
export const TOKEN_GAMES: Record<TokenGameId, TokenGameRules> = {
  'love-letter': {
    name: 'Love Letter',
    minPlayers: 2,
    maxPlayers: 6,
    toWin: { 2: 6, 3: 5, 4: 4, 5: 3, 6: 3 },
    rules: [
      { text: "A round's winner gains 1 favor token; a tied round gives each tied player 1", page: 6 },
      { text: 'Tokens to win: 6 with 2 players, 5 with 3, 4 with 4, 3 with 5 or 6', page: 7 },
      { text: 'Several players can win together', page: 7 },
    ],
  },
};

/** The games a category pad scores. */
export type CategoryGameId = 'analyze-me';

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

/**
 * The category games, scored as their rulebooks have them (the PDFs in
 * Blob, #384; page numbers are the PDF's own). Analyze Me's rulebook covers
 * 3 to 8 players, though the collection lists it for 3 to 10.
 */
export const CATEGORY_GAMES: Record<CategoryGameId, CategoryGameRules> = {
  'analyze-me': {
    name: 'Analyze Me',
    minPlayers: 3,
    maxPlayers: 8,
    categories: ['Play', 'Work', 'Social', 'Private'],
    rules: (players) => [
      { text: 'Win by taking one Question Card from each of the **4** categories', page: 2 },
      { text: 'The Shrink Apprentice guesses which Patient gave which Answer Card', page: 3 },
      {
        text:
          players <= 5
            ? `With **${players}** players, guess every answer right to win the card`
            : `With **${players}** players, guess at least **${players === 6 ? 3 : 4}** right to win the card`,
        page: 4,
      },
    ],
  },
};

/**
 * How a card game is won: the first to reach `to` points ends it, or it
 * ends after `rounds` rounds; `low` when the lowest total wins.
 */
export type CardGameGoal = { to: number; low: boolean } | { rounds: number; low: boolean };

/** A card game's pad: who plays, how it's won, and what the page says. */
export interface CardGameRules {
  name: string;
  /**
   * Two partnerships of two, scored as teams (partners sit opposite:
   * players 1 and 3 against 2 and 4). Otherwise each player for themselves.
   */
  teams: boolean;
  minPlayers: number;
  maxPlayers: number;
  goal: CardGameGoal;
  /** What a round is called at this game: a hand, a hole. */
  round: string;
  /** The scoring the pad applies, as the page states it under the sheet. */
  rule: string;
}

/**
 * The card games, scored as their rules sheets (the PDFs in Blob, #384) have them
 * (Uno's printed rules; the others The Game Room's own sheets for Card
 * Deck). Where a sheet leaves something open, `rule` says what the pad
 * does.
 */
export const CARD_GAMES: Record<CardGameId, CardGameRules> = {
  uno: {
    name: 'Uno',
    teams: false,
    minPlayers: 2,
    maxPlayers: 10,
    goal: { to: 500, low: false },
    round: 'Round',
    rule: "The player who goes out scores the cards left in everyone else's hands: number cards their face value, Draw Two, Reverse and Skip 20, Wild and Wild Draw Four 50. First to 500 wins.",
  },
  rummy: {
    name: 'Rummy',
    teams: false,
    minPlayers: 2,
    maxPlayers: 6,
    goal: { to: 100, low: false },
    round: 'Hand',
    rule: "The player who goes out scores the cards left in everyone else's hands: face cards 10, aces 1, the rest their face value. First to 100 wins. Gin Rummy scores differently and isn't on this pad.",
  },
  hearts: {
    name: 'Hearts',
    teams: false,
    minPlayers: 3,
    maxPlayers: 5,
    goal: { to: 100, low: true },
    round: 'Hand',
    rule: 'Each heart taken is 1 point and the queen of spades 13, so a hand holds 26. Shoot the moon (take them all) and you score 0 and everyone else 26. When someone reaches 100, the lowest score wins.',
  },
  golf: {
    name: 'Golf',
    teams: false,
    minPlayers: 2,
    maxPlayers: 6,
    goal: { rounds: 9, low: true },
    round: 'Hole',
    rule: "Enter each player's six cards as they score: ace 1, 2 is minus 2, number cards their face value, jacks and queens 10, kings 0, a pair in a column 0. Nine holes; the lowest total wins.",
  },
  spades: {
    name: 'Spades',
    teams: true,
    minPlayers: 4,
    maxPlayers: 4,
    goal: { to: 500, low: false },
    round: 'Hand',
    rule: "A partnership that makes its contract (both bids added) scores 10 a trick bid and 1 a trick over (a bag); short of it, it loses 10 a trick bid. Every 10 bags costs 100. A bid of 0 is nil: 100 if you take no tricks, minus 100 if you take any. A nil bidder's tricks don't count toward the partner's bid; they score nothing but count as the partnership's bags. First partnership to 500 wins.",
  },
  euchre: {
    name: 'Euchre',
    teams: true,
    minPlayers: 4,
    maxPlayers: 4,
    goal: { to: 10, low: false },
    round: 'Hand',
    rule: "The makers (the team that chose trump) score 1 for 3 or 4 tricks and 2 for all 5, or 4 if one of them went alone and took all 5. Take fewer than 3 and they're euchred: the other team scores 2. First team to 10 wins.",
  },
};

/**
 * Every pad, by its path after /score/: `<slug>` for a game in the
 * collection, `<slug>/<part>` for a game inside one, `part` being the slug
 * its rulebook tab has.
 */
const PADS: ReadonlyMap<string, ScorePad> = new Map<string, ScorePad>([
  ['7-wonders', { kind: 'seven-wonders' }],
  ['ticket-to-ride', { kind: 'ticket-to-ride' }],
  ['dominion', { kind: 'dominion' }],
  ['uno', { kind: 'rounds', game: 'uno' }],
  ['card-deck/rummy', { kind: 'rounds', game: 'rummy' }],
  ['card-deck/hearts', { kind: 'rounds', game: 'hearts' }],
  ['card-deck/golf', { kind: 'rounds', game: 'golf' }],
  ['card-deck/spades', { kind: 'rounds', game: 'spades' }],
  ['card-deck/euchre', { kind: 'rounds', game: 'euchre' }],
  ['love-letter', { kind: 'tokens', game: 'love-letter' }],
  ['analyze-me', { kind: 'categories', game: 'analyze-me' }],
  ['dungeon-crawler-carl-unstoppable', { kind: 'campaign', game: 'dungeon-crawler-carl-unstoppable' }],
  ['taboo', { kind: 'teams', game: 'taboo' }],
  ['poetry-for-neanderthals', { kind: 'teams', game: 'poetry-for-neanderthals' }],
  ['caroling-charades', { kind: 'teams', game: 'caroling-charades' }],
]);

// A missing slug (a route without one) keys as "undefined", which no pad has.
const key = (slug: string | undefined, part?: string) => (part ? `${String(slug)}/${part}` : String(slug));

/** The pad for a game, or for a game inside one (`part`), if it has one. */
export function scorePadFor(slug: string | undefined, part?: string): ScorePad | undefined {
  return PADS.get(key(slug, part));
}

/** Where a game's pad is, or a game inside one's; null when it has none. */
export function scorePadPath(slug: string, part?: string): string | null {
  return PADS.has(key(slug, part)) ? `/score/${key(slug, part)}` : null;
}

/**
 * A rulebook tab whose game's pad opens set for it: Europe's tab opens
 * Ticket to Ride's on the Europe map.
 */
const TAB_CHOICES: Readonly<Record<string, string>> = { 'ticket-to-ride/europe': '?map=europe' };

/**
 * Where a rules tab's Score link goes: the pad of the game the tab is for
 * (a deck's Hearts), else its game's pad, set for the tab where it can be
 * (TAB_CHOICES); null when there is neither.
 */
export function scorePadLink(slug: string, part?: string): string | null {
  const game = scorePadPath(slug);
  return scorePadPath(slug, part) ?? (game && `${game}${TAB_CHOICES[key(slug, part)] ?? ''}`);
}

/** Every pad's path after /score/, for the tests that check each is a real game. */
export const SCORE_PAD_KEYS: readonly string[] = [...PADS.keys()];

/**
 * Games in the collection with a pad of their own, which a card and the
 * rules page link to as Score.
 */
export const SCORE_CALCULATORS: ReadonlySet<string> = new Set(SCORE_PAD_KEYS.filter((k) => !k.includes('/')));
