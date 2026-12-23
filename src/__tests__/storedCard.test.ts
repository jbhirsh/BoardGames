// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { storedCard } from '../../api/_lib/storedCard';
import { readCard, type CardKind } from '../data/gameCards';

// What a save may keep (api/_lib/storedCard.ts): the part's shape, which is
// the shape the page's readers accept, with plain text in every line.

const AT = { sources: [{ book: 1, page: 3, quote: 'You score 1 point for every 3 coins' }] };
const VALID: Record<CardKind, object[]> = {
  setup: [
    {
      counts: [2, 3],
      levels: true,
      lines: [
        { id: 's1', text: ['Deal ', { n: '5' }, ' tiles.'], counts: [2], level: 'new', starts: false, ...AT },
        { id: 's2', text: ['Shuffle.'], counts: null, level: null, starts: false, ...AT },
      ],
    },
  ],
  scoring: [{ rules: [{ id: 'r1', text: 'A coin is **1** point.', counts: null, outcome: 'win', ...AT }] }],
  howto: [
    {
      lines: [
        { id: 'h1', section: 'goal', text: 'Find your agents first.', counts: null, level: null, phase: null, ...AT },
        {
          id: 'h2',
          section: 'turn',
          text: 'With **4** players, two on a team.',
          counts: [4],
          level: 'experienced',
          phase: 'Night',
          ...AT,
        },
        {
          id: 'h3',
          section: 'forget',
          text: 'A line the owner wrote.\n- Pass: keep it.\n- Fail: lose it.',
          counts: null,
          level: null,
          phase: null,
          sources: [],
        },
      ],
    },
  ],
  calculator: [
    {
      type: 'scoreboard',
      targetByCount: null,
      tokens: null,
      target: 100,
      rounds: null,
      direction: 'low',
      start: 0,
      negatives: true,
      ...AT,
    },
    {
      type: 'sheet',
      direction: 'high',
      categories: [
        { id: 'c1', label: 'Unused food', rate: { count: 1, points: -1 }, held: null, ...AT },
        { id: 'c2', label: 'Buildings', rate: null, held: null, ...AT },
      ],
    },
    {
      type: 'teams',
      unit: 'points',
      turns: 3,
      turnsLabel: 'Turns each',
      kinds: [
        {
          id: 'points',
          label: 'Points',
          note: '1 point each',
          points: 1,
          to: 'self',
          sources: [],
        },
      ],
      names: null,
      bands: null,
      twoPlayer: null,
      target: 30,
      turnSeconds: 60,
      ...AT,
    },
    { type: 'none', why: 'A co-op with no points.', sources: [] },
    { type: 'needs-custom', reason: 'A campaign sheet.', ...AT },
  ],
};
const cases = (Object.keys(VALID) as CardKind[]).flatMap((kind) => VALID[kind].map((card) => [kind, card] as const));

describe('storedCard', () => {
  it.each(cases)('keeps a %s card the page reads, unchanged', (kind, card) => {
    expect(storedCard(kind, card)).toEqual({ card });
    expect(readCard(kind, JSON.stringify(card))).not.toBeNull();
  });

  it('keeps only the fields of the part', () => {
    expect(storedCard('scoring', { ...VALID.scoring[0], extra: 1 })).toEqual({ card: VALID.scoring[0] });
  });

  it('refuses a card that is not its part, or has a piece the page would refuse', () => {
    const [setup] = VALID.setup as [{ lines: object[] }];
    for (const [kind, body] of [
      ['setup', {}],
      ['setup', { ...setup, counts: [] }],
      ['setup', { ...setup, lines: [{ ...setup.lines[0], text: [{ n: 'x'.repeat(21) }] }] }],
      ['scoring', VALID.setup[0]],
      ['calculator', { type: 'scoreboard' }],
      ['calculator', { ...(VALID.calculator[0] as object), rounds: 0 }],
      [
        'calculator',
        {
          type: 'teams',
          unit: 'points',
          turns: 3,
          turnsLabel: 'Turns each',
          kinds: [
            {
              id: 'points',
              label: 'Points',
              note: '1 point each',
              points: 1,
              to: 'self',
              sources: [],
            },
          ],
          names: null,
          bands: null,
          twoPlayer: null,
          target: null,
          turnSeconds: 0,
          ...AT,
        },
      ],
      ['calculator', { type: 'sheet', direction: 'high', categories: [] }],
      ['calculator', { type: 'mystery' }],
    ] as const)
      expect(storedCard(kind, body), JSON.stringify(body)).toHaveProperty('problem');
  });

  it('keeps the counts of a rule, and reads one with none as for every count', () => {
    const rule = { id: 'r', text: 'A coin is **1** point.', outcome: null, ...AT };
    expect(storedCard('scoring', { rules: [{ ...rule, counts: [2, 3] }] })).toEqual({
      card: { rules: [{ ...rule, counts: [2, 3] }] },
    });
    expect(storedCard('scoring', { rules: [rule] })).toEqual({ card: { rules: [{ ...rule, counts: null }] } });
    expect(storedCard('scoring', { rules: [{ ...rule, counts: [0] }] })).toHaveProperty('problem');
    expect(storedCard('scoring', { rules: [{ ...rule, counts: 'all' }] })).toHaveProperty('problem');
  });

  it('accepts a line with no sources at all, and refuses a source that is not whole', () => {
    const NONE = { sources: [] };
    const rule = { id: 'r', text: 'A coin is **1** point.', outcome: null, counts: null };
    const line = { id: 's', text: ['Shuffle.'], counts: null, level: null, starts: false };
    const setup = (l: object) => ({ counts: [2], levels: false, lines: [l] });
    expect(storedCard('scoring', { rules: [{ ...rule, ...NONE }] })).toEqual({
      card: { rules: [{ ...rule, ...NONE }] },
    });
    expect(storedCard('setup', setup({ ...line, ...NONE }))).toEqual({ card: setup({ ...line, ...NONE }) });
    for (const half of [
      { sources: [{ book: 1, page: 3 }] },
      { sources: [{ book: 1, quote: 'x' }] },
      { sources: [{ page: 3, quote: 'x' }] },
      { sources: [null] },
    ]) {
      expect(storedCard('scoring', { rules: [{ ...rule, ...half }] }), JSON.stringify(half)).toHaveProperty('problem');
      expect(storedCard('setup', setup({ ...line, ...half })), JSON.stringify(half)).toHaveProperty('problem');
    }
  });

  it('keeps up to six sources on a line and refuses a seventh', () => {
    const rule = { id: 'r', text: 'A coin is **1** point.', outcome: null, counts: null };
    const at = (page: number) => ({ book: 1, page, quote: `Quote ${page}.` });
    const six = [1, 2, 3, 4, 5, 6].map(at);
    expect(storedCard('scoring', { rules: [{ ...rule, sources: six }] })).toEqual({
      card: { rules: [{ ...rule, sources: six }] },
    });
    expect(storedCard('scoring', { rules: [{ ...rule, sources: [...six, at(7)] }] })).toHaveProperty('problem');
  });

  it('reads a card stored with the older single source as a list of one', () => {
    const old = {
      id: 'r',
      text: 'A coin is **1** point.',
      outcome: null,
      counts: null,
      sources: [{ book: 1, page: 3, quote: 'Q.' }],
    };
    const none = { id: 'n', text: 'A coin.', outcome: null, counts: null, sources: [] };
    expect(storedCard('scoring', { rules: [old, none] })).toEqual({
      card: {
        rules: [
          {
            id: 'r',
            text: 'A coin is **1** point.',
            outcome: null,
            counts: null,
            sources: [{ book: 1, page: 3, quote: 'Q.' }],
          },
          { id: 'n', text: 'A coin.', outcome: null, counts: null, sources: [] },
        ],
      },
    });
  });

  it('refuses markup, a link or an @name in a line of a card', () => {
    for (const words of ['<b>bold</b>', 'See www.example.com', 'Ask @someone', 'mail me@x.io']) {
      expect(storedCard('scoring', { rules: [{ id: 'r', text: words, outcome: null, ...AT }] })).toHaveProperty(
        'problem',
      );
      expect(storedCard('calculator', { type: 'none', why: words, sources: [] })).toHaveProperty('problem');
      expect(
        storedCard('setup', {
          counts: [2],
          levels: false,
          lines: [{ id: 's', text: [words], counts: null, level: null, starts: false, ...AT }],
        }),
      ).toHaveProperty('problem');
    }
  });

  it('says which line of the card holds what, by what the line is', () => {
    const setup = (text: (string | { n: string })[]) => ({
      counts: [2],
      levels: false,
      lines: [{ id: 's', text, counts: null, level: null, starts: false, ...AT }],
    });
    const link = 'holds a link, an address or an @name';
    expect(storedCard('setup', setup(['Deal ', { n: 'x.com' }]))).toEqual({ problem: `a setup line ${link}` });
    expect(storedCard('setup', setup(['Deal ', { n: '5' }]))).toHaveProperty('card');
    expect(storedCard('setup', setup(['<b>', { n: 'x' }, '</b>']))).toEqual({ problem: 'a setup line holds markup' });
    expect(storedCard('scoring', { rules: [{ id: 'r', text: 'See x.com', outcome: null, ...AT }] })).toEqual({
      problem: `a rule ${link}`,
    });
    const sheet = (label: string) => ({
      type: 'sheet',
      direction: 'high',
      categories: [{ id: 'c', label, rate: null, held: null, ...AT }],
    });
    expect(storedCard('calculator', sheet('<b>Birds</b>'))).toEqual({ problem: 'a category holds markup' });
    expect(storedCard('calculator', sheet('Birds'))).toHaveProperty('card');
    expect(storedCard('calculator', { type: 'none', why: '<i>x</i>', sources: [] })).toEqual({
      problem: 'the reason holds markup',
    });
    expect(storedCard('calculator', { type: 'needs-custom', reason: 'See x.com', ...AT })).toEqual({
      problem: `the reason ${link}`,
    });
    // The parts with no words of their own have nothing to check.
    expect(storedCard('calculator', VALID.calculator[0]!)).toEqual({ card: VALID.calculator[0] });
    expect(storedCard('calculator', VALID.calculator[2]!)).toEqual({ card: VALID.calculator[2] });
  });

  it('says where a card went wrong: the field, or its body as a whole', () => {
    expect(storedCard('scoring', null)).toHaveProperty(
      'problem',
      expect.stringMatching(/^the card is not a scoring card \(its body: .+\)$/) as string,
    );
    expect(storedCard('scoring', { rules: [{ id: 'r', text: '', outcome: null, ...AT }] })).toHaveProperty(
      'problem',
      expect.stringMatching(/^the card is not a scoring card \(rules\.0\.text: .+\)$/) as string,
    );
  });

  it('agrees with the page’s readers about a card with one value changed', () => {
    const value = fc.oneof(
      fc.integer({ min: -3, max: 200000 }),
      fc.constantFrom(null, true, false, 'x', '', [], {}, 'high', 'low', 'new'),
    );
    fc.assert(
      fc.property(fc.constantFrom(...cases), fc.nat(), value, ([kind, card], at, replacement) => {
        // Change the value at one path of the card, found by walking its keys.
        const paths: (string | number)[][] = [];
        const walk = (v: unknown, path: (string | number)[]) => {
          if (typeof v !== 'object' || v === null) return paths.push(path);
          for (const [k, child] of Object.entries(v as Record<string, unknown>))
            walk(child, [...path, Array.isArray(v) ? Number(k) : k]);
        };
        walk(card, []);
        const path = paths[at % paths.length]!;
        const copy = structuredClone(card) as Record<string | number, unknown>;
        let node = copy;
        for (const key of path.slice(0, -1)) node = node[key] as Record<string | number, unknown>;
        node[path.at(-1)!] = replacement;
        const text = JSON.stringify(copy);
        const server = storedCard(kind, copy);
        const reads = readCard(kind, text) !== null;
        // Whatever the server stores the page reads; what it refuses the page would too, bar plain-text rules (a blank line, markup) which only the server holds.
        if ('card' in server) expect(reads).toBe(true);
        else if (reads) expect(server.problem).toMatch(/is blank|is longer|holds/);
      }),
      { numRuns: 400 },
    );
  });
});

describe('a How to play line that is not plain text', () => {
  it('is refused, naming it a line', () => {
    const lines = [
      { id: 'h1', section: 'goal', text: 'See https://example.com now.', counts: null, level: null, ...AT },
    ];
    expect((storedCard('howto', { lines }) as { problem: string }).problem).toContain('a line');
  });

  it('gives a How to play line from before phases none, and holds a phase to the text rules', () => {
    const old = { id: 'h1', section: 'turn', text: 'Roll.', counts: null, level: null, sources: [] };
    expect(storedCard('howto', { lines: [old] })).toEqual({ card: { lines: [{ ...old, phase: null }] } });
    expect((storedCard('howto', { lines: [{ ...old, phase: '<b>Day</b>' }] }) as { problem: string }).problem).toBe(
      'its phase holds markup',
    );
    expect('problem' in storedCard('howto', { lines: [{ ...old, phase: 'P'.repeat(41) }] })).toBe(true);
  });

  it('takes a second page only just after the first', () => {
    const at = (endPage: number) =>
      storedCard('scoring', {
        rules: [
          { id: 'a', text: 'x', counts: null, outcome: null, sources: [{ book: 1, page: 2, endPage, quote: 'q' }] },
        ],
      });
    expect(at(3)).toHaveProperty('card');
    expect(at(4)).toEqual({
      problem: 'the card is not a scoring card (rules.0.sources.0.endPage: a quote crosses one page break)',
    });
    expect(at(2)).toHaveProperty('problem');
  });
});
