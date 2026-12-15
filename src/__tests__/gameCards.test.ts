// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  readCard,
  plainRule,
  readCards,
  ruleLinesOf,
  seatsOf,
  setupCardOf,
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

describe('plainRule', () => {
  it('drops the stars an older draft marked a number with', () => {
    expect(plainRule('Gain **2** points, **3** if tied')).toBe('Gain 2 points, 3 if tied');
    expect(plainRule('No markup')).toBe('No markup');
  });
});
