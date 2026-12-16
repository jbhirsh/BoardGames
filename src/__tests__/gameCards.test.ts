// @vitest-environment node
import { EUCHRE, SPADES } from './helpers/handCards';
import { describe, expect, it } from 'vitest';
import {
  CARD_BOUNDS,
  forCounts,
  readCard,
  plainRule,
  readCards,
  ruleLinesOf,
  howtoLinesOf,
  seatsOf,
  teamRulesOf,
  setupCardOf,
  type HowtoJson,
  type ScoringJson,
  type SetupCardJson,
} from '../data/gameCards';

const SRC = { book: 1, page: 2, quote: 'Take four tokens of each colour' };
const SETUP: SetupCardJson = {
  counts: [2, 3, 4],
  levels: true,
  lines: [
    {
      id: 'tokens',
      text: ['Take ', { n: '4' }, ' gem tokens of each colour.'],
      counts: [2],
      level: null,
      starts: false,
      ...SRC,
    },
    {
      id: 'tokens-more',
      text: ['Take ', { n: '5' }, ' gem tokens.'],
      counts: [3, 4],
      level: null,
      starts: false,
      ...SRC,
    },
    { id: 'new', text: ['Skip the variants.'], counts: null, level: 'new', starts: false, ...SRC },
    { id: 'exp', text: ['Play the variants.'], counts: null, level: 'experienced', starts: false, ...SRC },
  ],
};

describe('the setup card from data', () => {
  it('shows each line for its counts and level, with its page and quote', () => {
    const card = setupCardOf(SETUP);
    expect(card.counts).toEqual([2, 3, 4]);
    expect(card.levels).toBe(true);
    // The book names no starter: the card ends with the link to the first-player picker.
    expect(card.lines(2).map((l) => l.id)).toEqual(['tokens', 'new', 'pick-first']);
    expect(card.lines(3, true).map((l) => l.id)).toEqual(['tokens-more', 'exp', 'pick-first']);
    expect(card.lines(2)[0]).toEqual({
      id: 'tokens',
      text: ['Take ', { n: '4' }, ' gem tokens of each colour.'],
      page: 2,
      quote: SRC.quote,
    });
  });

  it('has no picker step when a line is marked as naming who starts, whatever its words', () => {
    const lines = [
      ...SETUP.lines,
      { ...SETUP.lines[2], id: 'first', text: ['The youngest player goes first.'], starts: true },
    ];
    expect(
      setupCardOf({ ...SETUP, lines })
        .lines(2)
        .map((l) => l.id),
    ).not.toContain('pick-first');
  });
});

describe('reading the stored cards', () => {
  it('counts a line as naming who starts only by its mark, never by its words', () => {
    const lines = [...SETUP.lines, { ...SETUP.lines[2], id: 'first', text: ['The youngest player goes first.'] }];
    expect(
      setupCardOf({ ...SETUP, lines })
        .lines(2)
        .map((l) => l.id),
    ).toContain('pick-first');
  });

  it('keeps the parts that read and drops the rest', () => {
    const cards = readCards([
      { gameId: 'azul', kind: 'setup', body: JSON.stringify(SETUP) },
      {
        gameId: 'azul',
        kind: 'scoring',
        body: JSON.stringify({ rules: [{ id: 'r', text: 'Most **15** wins', end: true, ...SRC }] }),
      },
      {
        gameId: 'azul',
        kind: 'calculator',
        body: JSON.stringify({
          type: 'scoreboard',
          targetByCount: null,
          tokens: null,
          target: 15,
          rounds: null,
          direction: 'high',
          start: 0,
          negatives: false,
          source: SRC,
        }),
      },
      { gameId: 'bad', kind: 'setup', body: '{"counts":[],"levels":false,"lines":[]}' },
      { gameId: 'bad', kind: 'calculator', body: 'not json' },
      { gameId: 'bad', kind: 'other', body: '{}' },
    ]);
    expect([...cards.keys()]).toEqual(['azul']);
    expect(Object.keys(cards.get('azul')!)).toEqual(['setup', 'scoring', 'calculator']);
    expect(ruleLinesOf(cards.get('azul')!.scoring!)).toEqual([{ text: 'Most 15 wins', page: 2, quote: SRC.quote }]);
    expect(seatsOf(cards.get('azul')!.setup)).toEqual({ min: 2, max: 4 });
    expect(seatsOf(undefined)).toEqual({ min: 2, max: 6 });
  });

  it('refuses a calculator that is not one of the types, or lacks what its type needs', () => {
    expect(readCard('calculator', '{"type":"sheet","direction":"high","categories":[]}')).toBeNull();
    expect(readCard('calculator', '{"type":"none"}')).toBeNull();
    expect(readCard('calculator', '{"type":"custom","reason":"x"}')).toBeNull();
    expect(
      readCard('calculator', '{"type":"needs-custom","reason":"Sets are scored each round","source":null}'),
    ).not.toBeNull();
    expect(
      readCard('calculator', '{"type":"none","why":"A co-op: you win or lose together.","source":null}'),
    ).not.toBeNull();
  });
});

describe('count-aware scoring rules', () => {
  const rule = (extra: object) => ({ id: 'r', text: 'Most **15** wins', end: false, ...SRC, ...extra });
  const read = (rules: object[]) => readCard('scoring', JSON.stringify({ rules })) as ScoringJson | null;

  it('reads a stored rule with no counts as for every count, and keeps those it has', () => {
    expect(read([rule({})])!.rules[0]!.counts).toBeNull();
    expect(read([rule({ counts: [2, 3] })])!.rules[0]!.counts).toEqual([2, 3]);
  });
  it('refuses counts that are not whole numbers from one, or too many', () => {
    expect(read([rule({ counts: [0] })])).toBeNull();
    expect(read([rule({ counts: [1.5] })])).toBeNull();
    expect(read([rule({ counts: 'all' })])).toBeNull();
    expect(read([rule({ counts: Array.from({ length: CARD_BOUNDS.countsMax + 1 }, (_, i) => i + 1) })])).toBeNull();
  });
  it('keeps the stars only in a rule for some counts', () => {
    expect(plainRule('Gain **2** points', null)).toBe('Gain 2 points');
    expect(plainRule('Gain **2** points', [2])).toBe('Gain **2** points');
  });
  it('says which players a rule is for, in American words', () => {
    expect(forCounts([2])).toBe('For 2 players: ');
    expect(forCounts([2, 3])).toBe('For 2 or 3 players: ');
    expect(forCounts([2, 3, 4])).toBe('For 2, 3 or 4 players: ');
    expect(forCounts([1])).toBe('For 1 player: ');
  });
  it('puts the counts in front of a rule for some players and leaves the others plain', () => {
    const json = read([rule({ counts: [2, 3] }), rule({ id: 's', text: 'Most **9** wins' })])!;
    expect(ruleLinesOf(json).map((l) => l.text)).toEqual(['For 2 or 3 players: Most **15** wins', 'Most 9 wins']);
  });
});

describe('plainRule', () => {
  it('drops the stars an older draft marked a number with', () => {
    expect(plainRule('Gain **2** points, **3** if tied')).toBe('Gain 2 points, 3 if tied');
    expect(plainRule('No markup')).toBe('No markup');
  });
});

describe('a line the owner wrote', () => {
  const NONE = { book: null, page: null, quote: null };
  it('reads with no page or quote, and shows none', () => {
    const setup = {
      counts: [2],
      levels: false,
      lines: [{ id: 's1', text: ['Shuffle.'], counts: null, level: null, starts: false, ...NONE }],
    };
    const rules = { rules: [{ id: 'r1', text: 'A coin is **1** point.', counts: null, end: false, ...NONE }] };
    const [line] = setupCardOf(readCard('setup', JSON.stringify(setup)) as SetupCardJson).lines(2);
    expect(line).toEqual({ id: 's1', text: ['Shuffle.'] });
    expect(ruleLinesOf(readCard('scoring', JSON.stringify(rules)) as ScoringJson)[0]).toEqual({
      text: 'A coin is 1 point.',
    });
    expect(readCard('scoring', JSON.stringify({ rules: [{ ...rules.rules[0], page: 2 }] }))).toBeNull();
  });
});

describe('the How to play card', () => {
  const line = (id: string, over: Partial<HowtoJson['lines'][number]> = {}): HowtoJson['lines'][number] => ({
    id,
    section: 'turn',
    text: 'Roll.',
    counts: null,
    level: null,
    book: 1,
    page: 3,
    quote: 'Roll the dice.',
    ...over,
  });
  const HOWTO: HowtoJson = {
    lines: [
      line('a'),
      line('b', { text: 'With **4** players, pair up.', counts: [4], book: null, page: null, quote: null }),
      line('c', { text: 'Take **2** cards.', counts: [2, 3] }),
      line('d', { text: 'Skip the extras.', level: 'new', section: 'first' }),
      line('e', { text: 'Use the extras.', level: 'experienced', section: 'first' }),
    ],
  };

  it('with no count picked, shows every line for the level and names the counts of one for some', () => {
    const lines = howtoLinesOf(HOWTO, null);
    expect(lines.map((l) => l.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(lines.map((l) => l.counted)).toEqual([false, false, false, false]);
    expect(lines[1]?.text).toBe('For 4 players: With 4 players, pair up.');
    expect(lines[2]?.text).toBe('For 2 or 3 players: Take 2 cards.');
  });

  it('at a count, keeps the lines for it and draws their numbers blue', () => {
    const lines = howtoLinesOf(HOWTO, 4);
    expect(lines.map((l) => l.id)).toEqual(['a', 'b', 'd']);
    expect(lines[1]).toEqual({ id: 'b', section: 'turn', text: 'With **4** players, pair up.', counted: true });
    expect(lines[0]).toMatchObject({ page: 3, quote: 'Roll the dice.' });
  });

  it('shows the experienced level instead of the new one', () => {
    expect(howtoLinesOf(HOWTO, 2, true).map((l) => l.id)).toEqual(['a', 'c', 'e']);
  });

  it('reads a stored card, and refuses a line with an unknown section', () => {
    expect(readCard('howto', JSON.stringify(HOWTO))).toEqual(HOWTO);
    const bad = { lines: [{ ...line('x'), section: 'nope' }] };
    expect(readCard('howto', JSON.stringify(bad))).toBeNull();
    expect(readCard('howto', '{"lines":"x"}')).toBeNull();
  });

  it('is one of the cards the games answer carries', () => {
    const cards = readCards([{ gameId: 'g', kind: 'howto', body: JSON.stringify(HOWTO) }]);
    expect(cards.get('g')?.howto).toEqual(HOWTO);
  });
});

describe('teamRulesOf', () => {
  const kind = {
    id: 'guessed',
    label: 'Guessed',
    note: '1 point each',
    points: 1,
    to: 'self' as const,
    book: null,
    page: null,
    quote: null,
  };
  const teams = {
    type: 'teams' as const,
    target: null,
    turnSeconds: 90,
    unit: 'cards' as const,
    turns: 2,
    turnsLabel: 'Rounds',
    kinds: [kind],
    names: null,
    bands: null,
    twoPlayer: null,
    source: SRC,
  };
  it('reads the card as it is: unit, turns, kinds and the timer', () => {
    expect(teamRulesOf(teams, 'Taboo', [])).toEqual({
      name: 'Taboo',
      unit: 'cards',
      seconds: 90,
      turns: 2,
      turnsLabel: 'Rounds',
      kinds: [kind],
      rules: [],
    });
    expect(teamRulesOf({ ...teams, turnSeconds: null }, 'Taboo', []).seconds).toBe(60);
  });
  it('carries the team names, ratings and two-player way where the card has them', () => {
    const lines = [{ text: 'Most wins' }];
    const got = teamRulesOf(
      {
        ...teams,
        names: ['Glad', 'Mad'],
        bands: [{ from: 0, name: 'Bad' }],
        twoPlayer: { kinds: [kind], turnsLabel: 'Turns as Poet', bands: null },
      },
      'Poetry',
      lines,
    );
    expect(got.teamNames).toEqual(['Glad', 'Mad']);
    expect(got.bands).toEqual([{ from: 0, name: 'Bad' }]);
    expect(got.twoPlayer).toEqual({ kinds: [kind], turnsLabel: 'Turns as Poet', rules: lines });
  });
});

describe('a hands card from stored text', () => {
  it('reads Euchre’s and Spades’ cards, with conditions of their own', () => {
    for (const card of [EUCHRE, SPADES]) {
      const read = readCards([{ gameId: 'g', kind: 'calculator', body: JSON.stringify(card) }]);
      expect(read.get('g')?.calculator).toEqual(card);
    }
  });
});
