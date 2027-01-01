import { rulebookFile, rulebookPath, type Served } from './fixtures/files';
import { GAMES_ANSWER } from './games';
import { SCORE_PAD_CARDS } from '../test-fixtures/scorePadCards';
import { SETUP_CARDS } from '../test-fixtures/setupCards';

/** A game's cards as stored and answered (#517), for edit sheet and card page specs; quotes are made up. */

type Part = 'setup' | 'scoring' | 'calculator' | 'howto';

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

/** SETUP with every fact about who starts and timing, as the review sheet shows and edits them. */
export const SETUP_FACTS = {
  ...SETUP,
  starter: { text: 'The youngest player goes first.', ...source(3, 'The youngest player goes first.') },
  teams: true,
  teamTimer: true,
  turnSeconds: 60,
  teamNames: ['Red team', 'Blue team'],
  startingTeam: { text: 'The Red team starts.', ...source(3, 'The Red team starts.') },
};

/** Setup steps with a list, a table and bold words (#696), one of them for three players only. */
export const SETUP_LAID_OUT = {
  ...SETUP,
  lines: [
    {
      id: 's1',
      text: ['**First round.** The first player places:\n- 1 settlement on an empty corner\n- 1 road next to it'],
      counts: null,
      level: null,
      starts: false,
      ...source(2, 'The first player places a settlement and a road next to it.'),
    },
    {
      id: 's2',
      text: ['Each player takes:\n| Piece | Number |\n| Armies | ', { n: '35' }, ' |\n| Cards | 5 |'],
      counts: [3],
      level: null,
      starts: false,
      ...source(2, 'Each player takes 35 armies and 5 cards.'),
    },
    SETUP.lines[2],
  ],
};

/** Scoring rules with a table and bold words (#696). */
export const SCORING_LAID_OUT = {
  rules: [
    {
      id: 'r1',
      text: '**Majority.** The most tiles in a region scores:\n| Place | Points |\n| 1st | 10 |\n| 2nd | 5 |',
      outcome: null,
      counts: null,
      ...source(5, 'The most tiles in a region scores 10 points, the second most 5.'),
    },
    {
      id: 'r2',
      text: 'The game ends when either happens:\n- The tile bag is empty.\n- A player fills their board.',
      outcome: 'neither',
      counts: null,
      ...source(6, 'The game ends when the bag is empty or a player fills their board.'),
    },
  ],
};

/** Scoring rules, one with a sentence over the writing limit (#696), and the mark the API puts on it. */
export const SCORING_LONG = {
  rules: [
    {
      id: 'r1',
      text: 'At the start of your turn, count the territories you hold, divide by three, round down, and take that many armies, but never fewer than **3**.',
      outcome: null,
      counts: null,
      ...source(5, 'Count your territories, divide by three and take that many armies.'),
    },
    {
      id: 'r2',
      text: 'The game ends when a player holds every territory',
      outcome: 'win',
      counts: null,
      ...source(6, 'The game ends when a player holds every territory.'),
    },
  ],
};
export const LONG_MARK = [{ line: 'r1', note: '26 words, over 20' }];

/** Scoring rules, the first citing four rulebook quotes (#594): the second shows beside it, the other two fold. */
export const SCORING_QUOTES = {
  rules: [
    {
      id: 'r1',
      text: 'Hold a continent: **3** points a turn',
      outcome: null,
      counts: null,
      sources: [
        source(5, 'Hold a continent for three points a turn.'),
        source(5, 'A continent is held when you own every territory in it.'),
        source(7, 'Points are counted at the start of your turn.'),
        source(8, 'A held continent keeps scoring until another player breaks it.'),
      ],
    },
    {
      id: 'r2',
      text: 'The game ends when a player holds every territory',
      outcome: 'win',
      counts: null,
      sources: [source(6, 'The game ends when a player holds every territory.')],
    },
  ],
};

/** Scoring rules with every kind of ending (#624): a win, a loss, one that is neither, and a point line. */
const SCORING_ENDS = {
  rules: [
    {
      id: 'r1',
      text: 'A player holds every territory',
      outcome: 'win',
      ...source(6, 'The game ends when a player holds every territory.'),
    },
    {
      id: 'r2',
      text: 'Your last army is removed',
      outcome: 'lose',
      ...source(6, 'A player with no armies left is out of the game.'),
    },
    {
      id: 'r3',
      text: 'The last round is played',
      outcome: 'neither',
      ...source(7, 'The game ends after the last round.'),
    },
    {
      id: 'r4',
      text: 'Hold a continent: **3** points a turn',
      outcome: null,
      ...source(5, 'Hold a continent for three points a turn.'),
    },
  ],
};

export const SCORING = {
  rules: [
    {
      id: 'r1',
      text: 'Hold a continent: **3** points a turn',
      outcome: null,
      ...source(5, 'Hold a continent for three points a turn.'),
    },
    {
      id: 'r2',
      text: 'The game ends when a player holds every territory',
      outcome: 'win',
      ...source(6, 'The game ends when a player holds every territory.'),
    },
  ],
};

/** A How to play card: goal, three steps, a four-player line and an owner's line. */
export const HOWTO = {
  lines: [
    {
      id: 'h1',
      section: 'goal',
      text: 'Reach the target score first.',
      counts: null,
      level: null,
      ...source(2, 'Be the first to reach the target score.'),
    },
    {
      id: 'h2',
      section: 'turn',
      text: 'Roll and collect cards.',
      counts: null,
      level: null,
      ...source(
        3,
        'Roll both dice. Every player with a settlement next to a matching tile collects one resource card.',
      ),
    },
    {
      id: 'h3',
      section: 'turn',
      text: 'Trade with the other players.',
      counts: null,
      level: null,
      ...source(3, 'Offer any trade you like to the other players.'),
    },
    {
      id: 'h4',
      section: 'forget',
      text: 'With **4** players, play two to a team.',
      counts: [4],
      level: null,
      ...source(3, 'With four players you play two to a team.'),
    },
    {
      id: 'h5',
      section: 'first',
      text: 'Skip the optional rules.',
      counts: null,
      level: null,
      sources: [],
    },
  ],
};

/** A How to play card with turn phases, and lines laying out steps and tables. */
export const HOWTO_LAID_OUT = {
  lines: [
    {
      id: 'h1',
      section: 'goal',
      phase: null,
      text: 'Reach the target score first.',
      counts: null,
      level: null,
      ...source(2, 'Be the first to reach the target score.'),
    },
    {
      id: 'h2',
      section: 'turn',
      phase: 'Morning',
      text: 'Start the day:\n1. Ready your cards.\n2. Draw one card.',
      counts: null,
      level: null,
      ...source(3, 'Each morning, ready your cards and draw one card.'),
    },
    {
      id: 'h3',
      section: 'turn',
      phase: 'Morning',
      text: 'Trade with the other players.',
      counts: null,
      level: null,
      ...source(3, 'Offer any trade you like to the other players.'),
    },
    {
      id: 'h4',
      section: 'turn',
      phase: 'Night',
      text: 'Monsters move by their border:\n- Black: one space.\n- Red: two spaces.',
      counts: null,
      level: null,
      ...source(4, 'Black monsters move one space; red monsters move two spaces.'),
    },
    {
      id: 'h5',
      section: 'forget',
      phase: null,
      text: 'The hand limit:\n| Players | Cards |\n| 2 | 8 |\n| 4 | 6 |',
      counts: null,
      level: null,
      ...source(5, 'With 2 players keep 8 cards; with 4 players keep 6 cards.'),
    },
  ],
};

export const SCOREBOARD = {
  type: 'scoreboard',
  target: 50,
  targetByCount: null,
  tokens: null,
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
    { id: 'c1', label: 'Eggs', rate: null, held: null, ...source(8, 'Score one point for each egg.') },
    {
      id: 'c2',
      label: 'Unused food',
      rate: { count: 2, points: 1 },
      held: null,
      ...source(8, 'One point for every two unused food.'),
    },
  ],
};

export const TEAMS = {
  type: 'teams',
  target: 30,
  turnSeconds: 45,
  unit: 'points',
  turns: 3,
  turnsLabel: 'Turns each',
  kinds: [{ id: 'points', label: 'Points', note: '1 point each', points: 1, to: 'self', sources: [] }],
  names: null,
  bands: null,
  twoPlayer: null,
  source: source(4, 'The first team to 30 wins.'),
};

/** Love Letter's way: the target follows the players, kept as hearts. */
export const HEARTS = {
  ...SCOREBOARD,
  target: null,
  targetByCount: [2, 3, 4].map((players) => ({ players, target: 7 - players })),
  tokens: 'heart',
};

/** A sheet with a box one player holds at a time (Catan's Longest Road). */
export const HELD = {
  type: 'sheet',
  direction: 'high',
  categories: [
    { id: 'c1', label: 'Towns', rate: null, held: null, ...source(8, 'Score one point for each town.') },
    { id: 'c2', label: 'Longest Road', rate: null, held: 2, ...source(8, 'The longest road scores two points.') },
  ],
};

/** Analyze Me's way: one card from each category wins. */
export const CATEGORIES = {
  type: 'categories',
  categories: ['Play', 'Work', 'Social', 'Private'],
  minPlayers: 3,
  maxPlayers: 8,
  source: source(2, 'Win one card from each category.'),
};

/** Euchre's way: a hand at a time, who chose trump and the tricks they took. */
export const HANDS = {
  type: 'hands',
  sides: ['Team 1', 'Team 2'],
  seats: null,
  inputs: [
    { id: 'makers', kind: 'pick', label: 'Who chose trump?', per: 'hand', min: 0, max: 1 },
    { id: 'tricks', kind: 'number', label: 'Tricks they took', per: 'hand', min: 0, max: 5 },
  ],
  rules: [
    {
      id: 'euchred',
      for: 'hand',
      when: [{ a: { in: 'tricks' }, cmp: '<', b: 3 }],
      give: [{ to: { otherThan: 'makers' }, points: 2 }],
      counters: [],
      ...{ sources: [] },
    },
    {
      id: 'made',
      for: 'hand',
      when: [],
      give: [{ to: { pick: 'makers' }, points: 1 }],
      counters: [],
      ...{ sources: [] },
    },
  ],
  counters: [],
  target: 10,
  rounds: null,
  direction: 'high',
  source: source(3, 'The first team to 10 points wins.'),
};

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
  tooLong: [] as { line: string; note: string }[],
  updatedAt: 1_700_000_000_000,
});

/** The four parts as the sheet reads them, each a draft or each approved. */
export const allParts = (calculator: unknown, status: 'draft' | 'approved') => [
  owned('setup', SETUP, status),
  owned('scoring', SCORING, status),
  owned('calculator', calculator, status),
  owned('howto', HOWTO, status),
];

/** A shelf game unknown to code, drawn only from approved cards: Mysterium's entry and rulebook renamed. */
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

/** Cards Against Humanity's score card: no end score and no set rounds, so its pad asks who won. */
export const GAMES_WHO_WON = {
  games: {
    ...GAMES_ANSWER.games,
    cards: [
      {
        gameId: 'cards-against-humanity',
        kind: 'calculator',
        body: JSON.stringify({ ...SCOREBOARD, target: null }),
      },
    ],
  },
};

/** SETUP_LAID_OUT with its last step's quote cut by a page break, so its chip names both pages (#594). */
const SETUP_CUT = {
  ...SETUP_LAID_OUT,
  lines: SETUP_LAID_OUT.lines.map((l) => {
    if (l.id !== 's3') return l;
    const { book, page, quote, ...line } = l;
    return { ...line, sources: [{ book, page, endPage: page + 1, quote }] };
  }),
};

/**
 * Stored cards (ci#362), so the coverage crawl (a route's first twelve pages) reaches each calculator
 * kind and ending. Cranium's hold a list and a table (#696). A new kind needs a game here. Quotes are
 * made up.
 */
const DEFAULT_CARDS: Array<[string, unknown, unknown]> = [
  ['azul', SHEET, SCORING_ENDS],
  ['codenames', SCOREBOARD, SCORING],
  ['cranium', TEAMS, SCORING_LAID_OUT],
  ['bananagrams', NONE, SCORING],
  ['exploding-kittens', CUSTOM, SCORING],
];

export const GAMES_WITH_CARDS = {
  games: {
    ...GAMES_ANSWER.games,
    cards: [
      // Every other game's setup card (test-fixtures/setup-cards.json).
      ...SETUP_CARDS.filter((c) => !DEFAULT_CARDS.some(([id]) => id === c.gameId)),
      // The score cards of the games whose pads are or were written in code (test-fixtures/score-pads.json).
      ...SCORE_PAD_CARDS.filter((c) => !DEFAULT_CARDS.some(([id]) => id === c.gameId)),
      ...DEFAULT_CARDS.flatMap(([gameId, calculator, scoring]) =>
        (
          [
            // Cranium keeps its turn length, for the table timer's specs.
            ['setup', gameId === 'cranium' ? { ...SETUP_CUT, turnSeconds: 60 } : SETUP],
            ['howto', HOWTO],
            ['scoring', scoring],
            ['calculator', calculator],
          ] as const
        ).map(([kind, body]) => ({ gameId, kind, body: JSON.stringify(body) })),
      ),
    ],
  },
};

/** The default Games answer with what differs from the owner's box stored on Catan's own rulebook. */
export const GAMES_ADJUSTED = {
  games: {
    ...GAMES_WITH_CARDS.games,
    collection: GAMES_WITH_CARDS.games.collection.map((g) =>
      g.id === 'catan'
        ? {
            ...g,
            rulebooks: g.rulebooks.map((r) =>
              r.sub === null && r.slug === null
                ? {
                    ...r,
                    changes: [
                      { says: 'Player aid', use: 'Building costs card' },
                      { says: 'Longest Route tile', use: 'Longest Road card' },
                      { says: 'Card trays', use: 'Loose stacks' },
                    ],
                  }
                : r,
            ),
          }
        : g,
    ),
  },
};

/** A setup step whose one quote a page break cuts, from page 5 to 6 of the page-break stand-in (#594). */
const SETUP_ACROSS = {
  counts: [2, 3, 4],
  levels: false,
  lines: [
    {
      id: 's1',
      text: ['Place a knight by each village'],
      counts: null,
      level: null,
      starts: false,
      sources: [
        {
          book: 1,
          page: 5,
          endPage: 6,
          quote: 'Every mounted knight guards one village and repels barbarian attackers without moving.',
        },
      ],
    },
  ],
};

const acrossBook = await rulebookFile('page-break');
const catanBook = await rulebookFile('catan');

/** The Games answer with QUEST carrying `setup`, its rulebook the stand-in `key`. */
function onBook(setup: object, key: string, book: Served) {
  const answer = withCards(['setup', setup]);
  return {
    games: {
      ...answer.games,
      collection: answer.games.collection.map((g) =>
        g.id === QUEST
          ? {
              ...g,
              rulebooks: g.rulebooks.map((r) => ({
                ...r,
                key,
                url: rulebookPath(key),
                size: book.bytes.length,
                hash: book.hash,
              })),
            }
          : g,
      ),
    },
  };
}

export const GAMES_ACROSS = onBook(SETUP_ACROSS, 'page-break', acrossBook);

/** A setup step citing page 5 of Catan's stand-in twice, so its one chip marks two passages (#915). */
export const GAMES_TWICE = onBook(
  {
    ...SETUP_ACROSS,
    lines: SETUP_ACROSS.lines.map((l) => ({
      ...l,
      sources: [
        source(5, 'Each of your settlements must connect to at least 1 of your own roads.'),
        source(5, 'You may only establish a city by upgrading one of your settlements.'),
      ],
    })),
  },
  'catan',
  catanBook,
);

/** Six places for one line, each on a page of its own. */
const SIX = [1, 2, 3, 4, 5, 6].map((page) => ({ book: 1, page, quote: `Rule ${page} of six.` }));
const line = { id: 'x1', counts: null, level: null, sources: SIX };

/** A setup step, a How to play line and a scoring rule each citing six places (#594). */
export const SETUP_SIX = { ...SETUP_ACROSS, lines: [{ ...line, starts: false, text: ['Put the board out'] }] };
export const SCORING_SIX = {
  rules: [{ id: 'r1', text: 'Guard a village', counts: null, outcome: null, sources: SIX }],
};
export const HOWTO_SIX = { lines: [{ ...line, section: 'turn', text: 'Guard a village.' }] };

const topicLine = (id: string, phase: string, text: string) => ({
  id,
  section: 'forget',
  phase,
  text,
  counts: null,
  level: null,
  sources: [],
});

/** The Games answer with a How to play card on Hogwarts Battle, its Don’t forget in two topics. */
export function withHogwartsCard() {
  const body = {
    lines: [
      { id: 'g', section: 'goal', text: 'Defeat every villain.', counts: null, level: null, sources: [] },
      topicLine('a', 'Cards', 'Discard your hand at the end of your turn.'),
      topicLine('b', 'Cards', 'Reshuffle your discard pile when your deck runs out.'),
      topicLine('c', 'Cards', 'Cards bought go to your discard pile.'),
      topicLine('d', 'Villains', 'Refill the villains at the end of the turn.'),
      topicLine('e', 'Villains', 'A stunned Hero loses half their cards.'),
      topicLine('f', 'Villains', 'Damage stays on a villain.'),
    ],
  };
  return {
    games: {
      ...GAMES_ANSWER.games,
      cards: [{ gameId: 'hogwarts-battle', kind: 'howto', body: JSON.stringify(body) }],
    },
  };
}
