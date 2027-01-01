// @vitest-environment node
import { EUCHRE, SPADES } from './helpers/handCards';
import { describe, expect, it } from 'vitest';
import {
  cardsOf,
  CARD_BOUNDS,
  forCounts,
  readCard,
  plainRule,
  readCards,
  ruleCountsOf,
  ruleLinesOf,
  seatsOfGame,
  howtoLinesOf,
  hasTopics,
  seatsOf,
  teamRulesOf,
  setupCardOf,
  withExtension,
  type HowtoJson,
  type ScoringJson,
  type SetupCardJson,
} from '../data/gameCards';

const SRC = { sources: [{ book: 1, page: 2, quote: 'Take four tokens of each colour' }] };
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
      quote: SRC.sources[0].quote,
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

describe('the setup card’s blue, asks, tags and pick link', () => {
  const at = { sources: [{ book: 1, page: 3, quote: 'q' }] };
  const line = (id: string, counts: number[] | null, text: SetupCardJson['lines'][number]['text'], book = 1) => ({
    id,
    text,
    counts,
    level: null,
    starts: false,
    sources: [{ ...at.sources[0], book }],
  });

  it('draws a number blue only in a line that is for some counts, never in one for every count', () => {
    const card = setupCardOf({
      counts: [2, 3],
      levels: false,
      lines: [
        line('all', null, ['Deal ', { n: '5' }, ' cards.']),
        line('every', [2, 3], ['Take ', { n: '4' }, ' tokens.']),
        line('some', [2], ['Remove ', { n: '1' }, ' card.']),
      ],
    });
    const [all, every, some] = card.lines(2);
    expect(all.text).toEqual(['Deal ', '5', ' cards.']);
    expect(every.text).toEqual(['Take ', '4', ' tokens.']);
    expect(some.text).toEqual(['Remove ', { n: '1' }, ' card.']);
  });

  it('leaves the Rule Helper shut, whatever counts its lines are for', () => {
    const card = setupCardOf({ counts: [2, 3], levels: false, lines: [line('a', [3], ['y'])] });
    expect(card.asks).toBeUndefined();
  });

  it('tags a tab’s lines with the tab’s name, and leaves the game’s own lines alone', () => {
    const json = {
      counts: [5, 6],
      levels: false,
      lines: [line('t', null, ['Use the frame.']), line('b', null, ['Base step.'], 2)],
    };
    const card = setupCardOf(json, { slug: 'five-six', label: '5–6' });
    expect(card.tags).toEqual({ 'five-six': '5–6' });
    const [t, b] = card.lines(5);
    expect(t.part).toBe('five-six');
    expect(b.part).toBeUndefined();
    expect(setupCardOf(json).tags).toEqual({});
    expect(setupCardOf(json).lines(5)[0].part).toBeUndefined();
  });

  it('keeps a line’s pick link, and adds no automatic Pick a player step beside it', () => {
    const json = {
      counts: [2],
      levels: false,
      lines: [line('p', null, [{ pick: 'Pick a player' }, ' to deal.'])],
    };
    expect(readCard('setup', JSON.stringify(json))).toEqual(json);
    expect(
      setupCardOf(json)
        .lines(2)
        .map((l) => l.id),
    ).toEqual(['p']);
    expect(setupCardOf(json).lines(2)[0].text).toEqual([{ pick: 'Pick a player' }, ' to deal.']);
  });

  it('reads no line whose segment is neither words, a number nor a pick', () => {
    const bad = { counts: [2], levels: false, lines: [line('p', null, [{ other: 'x' }] as never)] };
    expect(readCard('setup', JSON.stringify(bad))).toBeNull();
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
        body: JSON.stringify({ rules: [{ id: 'r', text: 'Most **15** wins', outcome: 'win', ...SRC }] }),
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
          ...SRC,
        }),
      },
      { gameId: 'bad', kind: 'setup', body: '{"counts":[],"levels":false,"lines":[]}' },
      { gameId: 'bad', kind: 'calculator', body: 'not json' },
      { gameId: 'bad', kind: 'other', body: '{}' },
    ]);
    expect([...cards.keys()]).toEqual(['azul']);
    expect(Object.keys(cards.get('azul')!)).toEqual(['setup', 'scoring', 'calculator']);
    expect(ruleLinesOf(cards.get('azul')!.scoring!, null)).toEqual([
      { text: 'Most 15 wins', outcome: 'win', page: 2, quote: SRC.sources[0].quote },
    ]);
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
  const rule = (extra: object) => ({ id: 'r', text: 'Most **15** wins', outcome: null, ...SRC, ...extra });
  const read = (rules: object[]) => readCard('scoring', JSON.stringify({ rules })) as ScoringJson | null;

  it('reads a stored rule with no counts as for every count, and keeps those it has', () => {
    expect(read([rule({})])!.rules[0].counts).toBeNull();
    expect(read([rule({ counts: [2, 3] })])!.rules[0].counts).toEqual([2, 3]);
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
    expect(forCounts([4, 5, 6, 7])).toBe('For 4 to 7 players: ');
    expect(forCounts([2, 3, 4, 6])).toBe('For 2, 3, 4 or 6 players: ');
  });
  it('shows every rule, unmarked and naming its counts, when the count is not known', () => {
    const json = read([rule({ counts: [2, 3] }), rule({ id: 's', text: 'Most **9** wins' })])!;
    expect(ruleLinesOf(json, null).map((l) => l.text)).toEqual(['For 2 or 3 players: Most 15 wins', 'Most 9 wins']);
  });
  it('shows only the rules for the number playing, its number marked', () => {
    const json = read([rule({ counts: [2, 3] }), rule({ id: 's', text: 'Most **9** wins' })])!;
    expect(ruleLinesOf(json, 2).map((l) => l.text)).toEqual(['Most **15** wins', 'Most 9 wins']);
    expect(ruleLinesOf(json, 4).map((l) => l.text)).toEqual(['Most 9 wins']);
  });
});

describe('ruleCountsOf', () => {
  const card = (...counts: (number[] | null)[]) =>
    ({
      rules: counts.map((c, i) => ({ id: `r${i}`, text: 'x', counts: c, outcome: null, sources: [] })),
    }) as ScoringJson;

  it('offers the setup card’s counts and the rules’ own, in order', () => {
    expect(ruleCountsOf(card([4], null), [3, 2])).toEqual({ counts: [2, 3, 4], differ: true });
  });

  it('leaves out the counts a game inside a deck does not seat', () => {
    expect(ruleCountsOf(card([2], [3, 5], [6]), [], { min: 3, max: 5 })).toEqual({ counts: [3, 5], differ: false });
    expect(ruleCountsOf(card([6], null), [4], { min: 4, max: 4 })).toEqual({ counts: [4], differ: false });
  });

  it('has nothing to ask where every count reads the same rules', () => {
    expect(ruleCountsOf(card(null), [2, 3]).differ).toBe(false);
    expect(ruleCountsOf(card([2, 3])).differ).toBe(false);
    expect(ruleCountsOf(card(null))).toEqual({ counts: [], differ: false });
  });
});

describe('seatsOfGame', () => {
  it('lists every count from the fewest to the most', () => {
    expect(seatsOfGame({ min: 5, max: 8 })).toEqual([5, 6, 7, 8]);
    expect(seatsOfGame({ min: 1, max: 10 })).toHaveLength(10);
  });

  it('lists none for a range too wide for a row of chips', () => {
    expect(seatsOfGame({ min: 1, max: 11 })).toEqual([]);
  });
});

describe('plainRule', () => {
  it('drops the stars an older draft marked a number with', () => {
    expect(plainRule('Gain **2** points, **3** if tied')).toBe('Gain 2 points, 3 if tied');
    expect(plainRule('No markup')).toBe('No markup');
  });
});

describe('a line the owner wrote', () => {
  const NONE = { sources: [] };
  it('reads with no page or quote, and shows none', () => {
    const setup = {
      counts: [2],
      levels: false,
      lines: [{ id: 's1', text: ['Shuffle.'], counts: null, level: null, starts: false, ...NONE }],
    };
    const rules = { rules: [{ id: 'r1', text: 'A coin is **1** point.', counts: null, outcome: null, ...NONE }] };
    const [line] = setupCardOf(readCard('setup', JSON.stringify(setup)) as SetupCardJson).lines(2);
    expect(line).toEqual({ id: 's1', text: ['Shuffle.'] });
    expect(ruleLinesOf(readCard('scoring', JSON.stringify(rules)) as ScoringJson, null)[0]).toEqual({
      text: 'A coin is 1 point.',
    });
    expect(readCard('scoring', JSON.stringify({ rules: [{ ...rules.rules[0], sources: [{ page: 2 }] }] }))).toBeNull();
  });
});

describe('the How to play card', () => {
  const line = (id: string, over: Partial<HowtoJson['lines'][number]> = {}): HowtoJson['lines'][number] => ({
    id,
    section: 'turn',
    text: 'Roll.',
    counts: null,
    level: null,
    sources: [{ book: 1, page: 3, quote: 'Roll the dice.' }],
    ...over,
  });
  const HOWTO: HowtoJson = {
    lines: [
      line('a'),
      line('b', { text: 'With **4** players, pair up.', counts: [4], sources: [] }),
      line('c', { text: 'Take **2** cards.', counts: [2, 3] }),
      line('d', { text: 'Skip the extras.', level: 'new', section: 'first' }),
      line('e', { text: 'Use the extras.', level: 'experienced', section: 'first' }),
    ],
  };

  it('with no count picked, shows every line for the level and names the counts of one for some', () => {
    const lines = howtoLinesOf(HOWTO, null);
    expect(lines.map((l) => l.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(lines[1]?.text).toBe('For 4 players: With 4 players, pair up.');
    expect(lines[2]?.text).toBe('For 2 or 3 players: Take 2 cards.');
  });

  it('reads a turn line’s phase, a card from before phases as having none, and refuses a phase past 40 characters', () => {
    const phased = { lines: [line('a', { phase: 'Upkeep' }), line('d', { section: 'first', phase: 'Upkeep' })] };
    expect(howtoLinesOf(phased, null).map((l) => l.phase)).toEqual(['Upkeep', null]);
    expect(howtoLinesOf(HOWTO, null).map((l) => l.phase)).toEqual([null, null, null, null]);
    const read = (lines: unknown[]) => readCard('howto', JSON.stringify({ lines }));
    expect(read([line('a', { phase: 'Upkeep' })])).not.toBeNull();
    expect(read([line('a', { phase: 'P'.repeat(41) })])).toBeNull();
  });

  it('keeps a Don’t forget line’s topic', () => {
    const lines = howtoLinesOf({ lines: [line('a', { section: 'forget', phase: 'Combat' })] }, null);
    expect(lines.map((l) => l.phase)).toEqual(['Combat']);
  });

  it('shows Don’t forget by topic from six lines, each with one, whatever the count picked', () => {
    const forget = (n: number, phase: string | null = 'Combat') =>
      Array.from({ length: n }, (_, i) => line(`f${i}`, { section: 'forget', phase, counts: [i % 2 === 0 ? 2 : 4] }));
    expect(hasTopics({ lines: forget(6) })).toBe(true);
    expect(hasTopics({ lines: forget(5) })).toBe(false);
    expect(hasTopics({ lines: [...forget(6), line('x', { section: 'forget' })] })).toBe(false);
    expect(hasTopics({ lines: [...forget(6), line('x', { phase: null })] })).toBe(true);
    expect(hasTopics({ lines: [] })).toBe(false);
  });

  it('at a count, keeps the lines for it and draws their numbers blue', () => {
    const lines = howtoLinesOf(HOWTO, 4);
    expect(lines.map((l) => l.id)).toEqual(['a', 'b', 'd']);
    expect(lines[1]).toEqual({
      id: 'b',
      section: 'turn',
      text: 'With **4** players, pair up.',
      phase: null,
    });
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
    sources: [],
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
    ...SRC,
  };
  it('reads the card as it is: unit, turns, kinds and the timer', () => {
    expect(teamRulesOf(teams, 'Taboo', () => [])).toEqual({
      name: 'Taboo',
      unit: 'cards',
      seconds: 90,
      turns: 2,
      turnsLabel: 'Rounds',
      kinds: [kind],
      rules: [],
    });
    expect(teamRulesOf({ ...teams, turnSeconds: null }, 'Taboo', () => []).seconds).toBe(60);
  });
  it('carries a target', () => {
    expect(teamRulesOf({ ...teams, target: 10 }, 'Wavelength', () => [])).toMatchObject({ target: 10 });
  });
  it('carries the team names, ratings and two-player way where the card has them', () => {
    const lines = [{ text: 'Most wins' }];
    const two = [{ text: 'Most wins for two' }];
    const got = teamRulesOf(
      {
        ...teams,
        names: ['Glad', 'Mad'],
        bands: [{ from: 0, name: 'Bad' }],
        twoPlayer: { kinds: [kind], turnsLabel: 'Turns as Poet', bands: null },
      },
      'Poetry',
      // Two play their own rules; sides of any size show them all.
      (players) => (players === 2 ? two : lines),
    );
    expect(got.teamNames).toEqual(['Glad', 'Mad']);
    expect(got.bands).toEqual([{ from: 0, name: 'Bad' }]);
    expect(got.twoPlayer).toEqual({ kinds: [kind], turnsLabel: 'Turns as Poet', rules: two });
    expect(got.rules).toBe(lines);
  });
  it('asks for the lines of four players where there is a two-player way, else of any number', () => {
    const asked: (number | null)[] = [];
    const ask = (players: number | null) => {
      asked.push(players);
      return [];
    };
    teamRulesOf(teams, 'Taboo', ask);
    teamRulesOf({ ...teams, twoPlayer: { kinds: [kind], turnsLabel: 'T', bands: null } }, 'Poetry', ask);
    expect(asked).toEqual([null, 4, 2]);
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

describe('cardsOf', () => {
  const setup = { steps: [] } as never;
  const scoring = { rules: [] } as never;
  const cards = new Map([
    ['hearts-game', { setup, scoring }],
    ['hearts-game.hearts', { scoring: { rules: [{}] } as never }],
  ]);
  it('takes each kind from the part’s card, else the game’s', () => {
    const got = cardsOf(cards, 'hearts-game', 'hearts');
    expect(got?.setup).toBe(setup);
    expect(got?.scoring).toBe(cards.get('hearts-game.hearts')!.scoring);
  });
  it('gives the game’s cards for no part or a part with none, and nothing for neither', () => {
    expect(cardsOf(cards, 'hearts-game')).toBe(cards.get('hearts-game'));
    expect(cardsOf(cards, 'hearts-game', 'spades')).toBe(cards.get('hearts-game'));
    expect(cardsOf(cards, 'azul', 'x')).toBeUndefined();
    expect(cardsOf(undefined, 'azul')).toBeUndefined();
  });
});

describe('a line with several sources, as the page reads it', () => {
  const sources = [
    { book: 1, page: 3, quote: 'First quote here.' },
    { book: 1, page: 5, quote: 'Second quote here.' },
    { book: 2, page: 5, quote: 'Third quote here.' },
  ];
  it('carries each rule’s outcome to its line, and reads an old `end` flag as an ending that is neither', () => {
    const rule = (extra: object) => ({ id: 'r', text: 'Rule.', counts: null, outcome: null, sources, ...extra });
    const outcomes = ruleLinesOf(
      {
        rules: [
          rule({ outcome: 'win' }),
          rule({ outcome: 'lose' }),
          rule({ outcome: null }),
          rule({ outcome: undefined, end: true }),
          rule({ outcome: undefined, end: false }),
        ],
      },
      null,
    ).map((l) => l.outcome);
    expect(outcomes).toEqual(['win', 'lose', undefined, 'neither', undefined]);
  });

  it('makes the first the page and quote, and the rest `more`, on a rule', () => {
    const [rule] = ruleLinesOf({ rules: [{ id: 'r', text: 'Score it.', counts: null, outcome: null, sources }] }, null);
    expect(rule).toEqual({
      text: 'Score it.',
      page: 3,
      quote: 'First quote here.',
      more: [
        { page: 5, quote: 'Second quote here.' },
        { page: 5, quote: 'Third quote here.' },
      ],
    });
  });

  it('has no `more` for one source, and the tab’s book names only its own chips on a setup line', () => {
    const card = setupCardOf(
      {
        counts: [5],
        levels: false,
        lines: [{ id: 'a', text: ['Use the frame.'], counts: null, level: null, starts: false, sources }],
      },
      { slug: 'five-six', label: '5–6' },
    );
    const [line] = card.lines(5);
    expect(line).toMatchObject({ page: 3, part: 'five-six', more: [{ page: 5, part: 'five-six' }, { page: 5 }] });
    expect(line.more![1]).not.toHaveProperty('part');
    const [rule] = ruleLinesOf(
      {
        rules: [{ id: 'r', text: 'x', counts: null, outcome: null, sources: sources.slice(0, 1) }],
      },
      null,
    );
    expect(rule).not.toHaveProperty('more');
  });
});

describe('a source in a book the page has no tab for', () => {
  const rules = {
    rules: [
      {
        id: 'r',
        text: 'Score it.',
        counts: null,
        outcome: null,
        sources: [
          { book: 2, page: 3, quote: 'base' },
          { book: 1, page: 4, quote: 'own' },
        ],
      },
    ],
  } as unknown as ScoringJson;

  it('has no chip, rather than one opening the wrong PDF', () => {
    expect(ruleLinesOf(rules, null, [undefined])[0]).toMatchObject({ page: 4, quote: 'own' });
    expect(ruleLinesOf(rules, null, [undefined])[0].more).toBeUndefined();
  });

  it('opens its own tab where the page has that book', () => {
    expect(ruleLinesOf(rules, null, ['box-2', 'box'])[0]).toMatchObject({
      page: 3,
      part: 'box',
      more: [{ page: 4, part: 'box-2' }],
    });
  });
});

describe('what a stored card can say, as a code card does', () => {
  const step = (id: string, counts: number[] | null, level: 'new' | 'experienced' | null = null) => ({
    id,
    text: [id],
    counts,
    level,
    starts: false,
    ...SRC,
  });
  const card = (counts: number[], lines: ReturnType<typeof step>[], more: Partial<SetupCardJson> = {}) =>
    setupCardOf({ counts, levels: false, lines, ...more });
  const ids = (c: ReturnType<typeof card>, players: number, experienced = false) =>
    c.lines(players, experienced).map((l) => l.id);

  it('adds no picker step where the card says nobody starts', () => {
    expect(ids(card([2], [step('a', null)], { nobodyStarts: true }), 2)).toEqual(['a']);
    expect(ids(card([2], [step('a', null)], { nobodyStarts: false }), 2)).toEqual(['a', 'pick-first']);
  });

  it('gives the counts only an extension seats the extension’s steps, and no others', () => {
    const base = card([3, 4], [step('base', null)], { nobodyStarts: true });
    const extension = card([4, 5, 6], [step('more', null)], { nobodyStarts: true });
    const both = withExtension(base, extension);
    expect(both.counts).toEqual([3, 4, 5, 6]);
    expect(both.asks).toBe(true);
    expect(both.levels).toBeUndefined();
    expect(ids(both, 4)).toEqual(['base']);
    expect(ids(both, 5)).toEqual(['more']);
    expect(withExtension(base, card([3, 4], [step('x', null)]))).toBe(base);
  });

  it('puts the counts in order and tags the extension’s steps as its own', () => {
    const both = withExtension(
      card([10, 11], [step('base', null)]),
      setupCardOf({ counts: [9, 2], levels: false, lines: [step('more', null)] }, { slug: 'five-six', label: '5–6' }),
    );
    expect(both.counts).toEqual([2, 9, 10, 11]);
    expect(both.tags).toHaveProperty('five-six');
  });

  it('keeps the level switch when either card has one', () => {
    const base = card([2], [step('base', null)]);
    const extension = setupCardOf({ counts: [3], levels: true, lines: [step('old', null, 'experienced')] });
    expect(withExtension(base, extension).levels).toBe(true);
    expect(ids(withExtension(base, extension), 3, true)).toContain('old');
  });
});

describe('a line’s marks as the page is given them', () => {
  it('marks no number in a setup step for every count, however its stars are cut', () => {
    const text = ['Take **5** and ', { pick: 'the dealer' }, ' **', { n: '6' }, '**.'];
    const step = { id: 's', text, counts: null, level: null, starts: true, sources: [] };
    expect(setupCardOf({ counts: [2, 3], levels: false, lines: [step] }).lines(2)[0].text).toEqual([
      'Take 5 and ',
      { pick: 'the dealer' },
      ' 6.',
    ]);
  });

  it('puts the counts on a line above one that opens on its list, so its first item stays one', () => {
    const rule = (text: string) => ({ id: 'r', text, counts: [2], outcome: null, sources: [] });
    const said = (text: string) => ruleLinesOf({ rules: [rule(text)] }, null)[0].text;
    expect(said('- Row: 2\n- Set: 5')).toBe('For 2 players: \n- Row: 2\n- Set: 5');
    expect(said('1. Count.\n2. Add.')).toBe('For 2 players: \n1. Count.\n2. Add.');
    expect(said('| A | B |\n| 1 | 2 |')).toBe('For 2 players: \n| A | B |\n| 1 | 2 |');
    expect(said('Score 2.')).toBe('For 2 players: Score 2.');
  });
});
