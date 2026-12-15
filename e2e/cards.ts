import { GAMES_ANSWER } from './games';

/**
 * A game's cards as the API stores them (#517, game_cards): the JSON each part
 * holds, as `GameCards` and `Games` answer them, for the specs of the edit
 * sheet's Setup and score row and of the pages drawn from the approved cards.
 * The quotes are made up, not any rulebook's.
 */

type Part = 'setup' | 'scoring' | 'calculator';

const source = (page: number, quote: string) => ({ book: 1, page, quote });

/** Setup steps for two to four players, one for three only, and a first-player line. */
export const SETUP = {
  counts: [2, 3, 4],
  levels: false,
  lines: [
    {
      id: 's1',
      text: ['Put the board in the middle of the table'],
      counts: null,
      level: null,
      starts: false,
      ...source(2, 'Put the board in the middle of the table.'),
    },
    {
      id: 's2',
      text: ['Each player takes ', { n: '35' }, ' armies'],
      counts: [3],
      level: null,
      starts: false,
      ...source(2, 'Each player takes 35 armies.'),
    },
    {
      id: 's3',
      text: ['The youngest player goes first'],
      counts: null,
      level: null,
      starts: true,
      ...source(3, 'The youngest player goes first.'),
    },
  ],
};

export const SCORING = {
  rules: [
    {
      id: 'r1',
      text: 'Hold a continent: **3** points a turn',
      end: false,
      ...source(5, 'Hold a continent for three points a turn.'),
    },
    {
      id: 'r2',
      text: 'The game ends when a player holds every territory',
      end: true,
      ...source(6, 'The game ends when a player holds every territory.'),
    },
  ],
};

export const SCOREBOARD = {
  type: 'scoreboard',
  target: 50,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  source: source(6, 'The first player to 50 points wins.'),
};

export const SHEET = {
  type: 'sheet',
  direction: 'high',
  categories: [
    { id: 'c1', label: 'Eggs', rate: null, ...source(8, 'Score one point for each egg.') },
    {
      id: 'c2',
      label: 'Unused food',
      rate: { count: 2, points: 1 },
      ...source(8, 'One point for every two unused food.'),
    },
  ],
};

export const TEAMS = { type: 'teams', target: 30, turnSeconds: 45, source: source(4, 'The first team to 30 wins.') };

export const NONE = {
  type: 'none',
  why: 'A co-operative game: the table wins or loses together.',
  source: source(7, 'Players win or lose together.'),
};

export const CUSTOM = {
  type: 'needs-custom',
  reason: 'Scores depend on a map no generic calculator draws.',
  source: source(9, 'Count the regions on the map.'),
};

/** What the owner's GameCards query answers for one part. */
export const owned = (kind: Part, body: unknown, status: 'draft' | 'approved') => ({
  kind,
  status,
  body: JSON.stringify(body),
  updatedAt: 1_700_000_000_000,
});

/** The three parts as the sheet reads them, each a draft or each approved. */
export const threeParts = (calculator: unknown, status: 'draft' | 'approved') => [
  owned('setup', SETUP, status),
  owned('scoring', SCORING, status),
  owned('calculator', calculator, status),
];

/**
 * A shelf game none of the code knows, so only its approved cards draw its
 * setup, Scoring Rules and Score Calculator: Mysterium's entry and
 * rulebook under another id and name.
 */
export const QUEST = 'fixture-quest';
const mysterium = GAMES_ANSWER.games.collection.find((g) => g.id === 'mysterium')!;

/** The Games answer with the shelf game QUEST, carrying its approved parts: `[kind, body]`. */
export function withCards(...parts: Array<[Part, unknown]>) {
  return {
    games: {
      ...GAMES_ANSWER.games,
      collection: [...GAMES_ANSWER.games.collection, { ...mysterium, id: QUEST, name: 'Fixture Quest', bggId: null }],
      cards: parts.map(([kind, body]) => ({ gameId: QUEST, kind, body: JSON.stringify(body) })),
    },
  };
}
