// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { calculatorInputs, partSummary, type CalcInput } from '../utils/cardsRow';
import type { CalculatorJson, PlayableCalculator } from '../data/gameCards';

// cardsRow.ts (#517, #575): exact Inputs lines for newer calculators, and part names.

const SRC = { sources: [{ book: 1, page: 4, quote: 'the words' }] };
const NONE = { sources: [] };
type Of<T extends CalculatorJson['type']> = Extract<CalculatorJson, { type: T }>;

const players = (text: string, note: string): CalcInput => ({
  text,
  fromRules: false,
  note,
  sources: [],
});
const NO_SEATS = players('Number of players, 2 to 6', 'Chosen by the players; no setup card, so 2 to 6');
const SEATS = players('Number of players, 3 to 5', 'Chosen by the players, within the setup card’s counts');
const typed = (text: string): CalcInput => ({
  text,
  fromRules: false,
  note: 'Typed in by the players',
  sources: [],
});
const rules = (text: string, page: number | null, quote: string | null, note: string | null): CalcInput => ({
  text,
  fromRules: true,
  note,
  sources: page === null || quote === null ? [] : [{ book: 1, page, quote }],
});

describe('partSummary, for the newer calculators', () => {
  it('names a categories card and a hands card', () => {
    const categories: Of<'categories'> = {
      type: 'categories',
      categories: ['a', 'b'],
      minPlayers: 2,
      maxPlayers: 4,
      ...SRC,
    };
    const hands: Of<'hands'> = {
      type: 'hands',
      sides: ['A', 'B'],
      seats: null,
      inputs: [],
      rules: [],
      counters: [],
      target: null,
      rounds: null,
      direction: 'high',
      ...SRC,
    };
    expect(partSummary('calculator', categories)).toBe('Categories to win');
    expect(partSummary('calculator', hands)).toBe('Scored by the hand');
  });
});

describe('calculatorInputs, a scoreboard with a target for each player count', () => {
  const board = (over: Partial<Of<'scoreboard'>>): Of<'scoreboard'> => ({
    type: 'scoreboard',
    targetByCount: null,
    tokens: null,
    target: null,
    rounds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    ...SRC,
    ...over,
  });
  const first = (card: PlayableCalculator) => calculatorInputs(card)[0];

  it('says each target with its players, singular for one', () => {
    expect(first(board({ targetByCount: [{ players: 2, target: 15 }] }))).toEqual(
      rules('Ends at 15 with 2 players', 4, 'the words', null),
    );
    expect(first(board({ targetByCount: [{ players: 1, target: 9 }] })).text).toBe('Ends at 9 with 1 player');
    expect(
      first(
        board({
          targetByCount: [
            { players: 2, target: 15 },
            { players: 3, target: 12 },
            { players: 4, target: 10 },
          ],
        }),
      ).text,
    ).toBe('Ends at 15 with 2 players, 12 with 3 players, 10 with 4 players');
  });

  it('puts rounds first, then the targets for each count, then the one target', () => {
    const byCount = [{ players: 2, target: 15 }];
    expect(first(board({ rounds: 3, targetByCount: byCount, target: 20 })).text).toBe('Ends after 3 rounds');
    expect(first(board({ rounds: 1, targetByCount: null, target: 20 })).text).toBe('Ends after 1 round');
    expect(first(board({ targetByCount: byCount, target: 20 })).text).toBe('Ends at 15 with 2 players');
    expect(first(board({ targetByCount: null, target: 20 })).text).toBe('Ends at 20');
    expect(first(board({ targetByCount: null, target: null })).text).toBe('Has no end of its own');
  });

  it('keeps the rest of the scoreboard’s lines', () => {
    expect(calculatorInputs(board({ targetByCount: [{ players: 2, target: 15 }], start: 2, negatives: true }))).toEqual(
      [
        rules('Ends at 15 with 2 players', 4, 'the words', null),
        rules('The highest total wins', 4, 'the words', null),
        rules('Everyone starts at 2', 4, 'the words', null),
        rules('A round can score below zero', 4, 'the words', null),
        NO_SEATS,
        typed('Players’ names'),
        typed('Each player’s score, every round'),
      ],
    );
  });
});

describe('calculatorInputs, a score sheet with a box held', () => {
  const cat = (id: string, over: object) => ({ id, label: `Box ${id}`, rate: null, held: null, ...SRC, ...over });
  const sheet = (...categories: object[]): Of<'sheet'> =>
    ({ type: 'sheet', direction: 'low', categories }) as Of<'sheet'>;

  it('says the points a held box gives, one point singular', () => {
    expect(calculatorInputs(sheet(cat('a', { held: 1 })))[0]).toEqual(
      rules('Box a', 4, 'the words', '1 pt to the player who holds it'),
    );
    expect(calculatorInputs(sheet(cat('a', { held: 2 })))[0]).toEqual(
      rules('Box a', 4, 'the words', '2 pts to the player who holds it'),
    );
    expect(calculatorInputs(sheet(cat('a', { held: 10 })))[0].note).toBe('10 pts to the player who holds it');
  });

  it('keeps a box with neither a rate nor held as typed in, with its page and words', () => {
    expect(calculatorInputs(sheet(cat('a', {})))[0]).toEqual({
      text: 'Box a',
      fromRules: false,
      note: 'Typed in by the players',
      sources: [{ book: 1, page: 4, quote: 'the words' }],
    });
  });

  it('says a rate by its rate, beside a held box, and the whole list in order', () => {
    expect(
      calculatorInputs(sheet(cat('a', { rate: { count: 1, points: 2 } }), cat('b', { held: 3 }), cat('c', {})), {
        min: 3,
        max: 5,
      }),
    ).toEqual([
      rules('Box a', 4, 'the words', '1 box a = 2 pts'),
      rules('Box b', 4, 'the words', '3 pts to the player who holds it'),
      {
        text: 'Box c',
        fromRules: false,
        note: 'Typed in by the players',
        sources: [{ book: 1, page: 4, quote: 'the words' }],
      },
      rules('The lowest total wins', null, null, 'From the scoring rules'),
      SEATS,
      typed('Players’ names'),
    ]);
  });
});

describe('calculatorInputs, a categories card', () => {
  const card: Of<'categories'> = {
    type: 'categories',
    categories: ['Play', 'Work', 'Social'],
    minPlayers: 3,
    maxPlayers: 8,
    sources: [{ book: 1, page: 2, quote: 'one of each' }],
  };

  it('says the categories to win, the players it takes, and what the players type', () => {
    expect(calculatorInputs(card)).toEqual([
      rules('Win by one card from each of Play, Work, Social', 2, 'one of each', null),
      rules('3 to 8 players', 2, 'one of each', null),
      typed('Players’ names'),
      typed('The categories each player has won a card from'),
    ]);
  });

  it('takes the players from the card, not the setup card’s seats', () => {
    expect(calculatorInputs(card, { min: 2, max: 4 })[1].text).toBe('3 to 8 players');
    expect(calculatorInputs({ ...card, minPlayers: 2, maxPlayers: 2 })[1].text).toBe('2 to 2 players');
  });
});

describe('calculatorInputs, a hands card', () => {
  const card: Of<'hands'> = {
    type: 'hands',
    sides: ['Us', 'Them'],
    seats: null,
    inputs: [
      { id: 'bid', kind: 'number', label: 'Bid', per: 'seat', min: 0, max: 13 },
      { id: 'alone', kind: 'tick', label: 'Went alone', per: 'hand', min: 0, max: 1 },
    ],
    rules: [
      { id: 'made', for: 'hand', when: [], give: [], counters: [], ...NONE },
      {
        id: 'cited',
        for: 'seat',
        when: [],
        give: [],
        counters: [],
        sources: [{ book: 1, page: 7, quote: 'it scores' }],
      },
    ],
    counters: [
      { id: 'bags', label: 'Bags', at: 10, points: -100 },
      { id: 'sets', label: 'Sets', at: 3, points: 1 },
    ],
    target: 10,
    rounds: null,
    direction: 'high',
    ...SRC,
  };

  it('lists each input typed, each rule, each counter, then the players and names', () => {
    expect(calculatorInputs(card)).toEqual([
      typed('Bid'),
      typed('Went alone'),
      rules('Rule made', null, null, 'The pad’s own'),
      rules('Rule cited', 7, 'it scores', null),
      rules('Bags: at 10, -100 points', null, null, 'From the scoring rules'),
      rules('Sets: at 3, 1 points', null, null, 'From the scoring rules'),
      NO_SEATS,
      typed('Players’ names'),
    ]);
  });

  it('says the setup card’s seats', () => {
    expect(calculatorInputs(card, { min: 3, max: 5 }).slice(-2)).toEqual([SEATS, typed('Players’ names')]);
  });

  it('is just the players and names for a card with no inputs, rules or counters', () => {
    expect(calculatorInputs({ ...card, inputs: [], rules: [], counters: [] })).toEqual([
      NO_SEATS,
      typed('Players’ names'),
    ]);
  });
});

describe('calculatorInputs, a teams card with kinds of point', () => {
  const kind = (id: string, over: object) => ({
    id,
    label: `Kind ${id}`,
    note: `note ${id}`,
    points: 1,
    to: 'self' as const,
    ...NONE,
    ...over,
  });
  const teams = (kinds: object[], turnSeconds: number | null = 45): Of<'teams'> =>
    ({
      type: 'teams',
      unit: 'points',
      turns: 3,
      turnsLabel: 'Turns each',
      kinds,
      names: null,
      bands: null,
      twoPlayer: null,
      target: null,
      turnSeconds,
      ...SRC,
    }) as Of<'teams'>;

  it('says a kind with no rulebook page as typed, and one with a page as the rules’ own, with its words', () => {
    expect(
      calculatorInputs(teams([kind('a', {}), kind('b', { sources: [{ book: 1, page: 9, quote: 'say it' }] })])),
    ).toEqual([
      rules('A turn lasts 45 seconds', 4, 'the words', null),
      typed('Kind a: note a'),
      rules('Kind b: note b', 9, 'say it', null),
      typed('Teams’ names'),
      typed('Points each turn'),
    ]);
  });

  it('says a kind with no note by its label alone', () => {
    const said = calculatorInputs(teams([kind('a', { note: '' }), kind('b', { ...SRC, note: '' })]));
    expect(said.map((i) => i.text).slice(1, 3)).toEqual(['Kind a', 'Kind b']);
  });

  it('puts the kinds after the turn and before the team names, for a turn of a minute too', () => {
    expect(calculatorInputs(teams([kind('a', {})], null))).toEqual([
      {
        text: 'A turn lasts a minute',
        fromRules: false,
        note: 'Not in the scoring rules, so a minute',
        sources: [],
      },
      typed('Kind a: note a'),
      typed('Teams’ names'),
      typed('Points each turn'),
    ]);
  });
});
