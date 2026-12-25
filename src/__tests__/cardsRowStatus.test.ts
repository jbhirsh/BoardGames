// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { calculatorInputs, partStatus, type PartView } from '../utils/cardsRow';
import type { CalculatorJson, PointKindJson, PlayableCalculator, ScoringJson, SetupCardJson } from '../data/gameCards';

// What the review sheet says under each part's name, and the inputs a calculator is given (#517).

const SRC = { sources: [{ book: 1, page: 4, quote: 'q' }] };
const SETUP: SetupCardJson = { counts: [2], levels: false, lines: [] };
const setup = (steps: number): SetupCardJson => ({
  ...SETUP,
  lines: Array.from({ length: steps }, (_, i) => ({
    id: `s${i}`,
    text: ['x'],
    counts: null,
    level: null,
    starts: false,
    ...SRC,
  })),
});
const scoring = (rules: number): ScoringJson => ({
  rules: Array.from({ length: rules }, (_, i) => ({ id: `r${i}`, text: 'x', counts: null, outcome: null, ...SRC })),
});
const part = (kind: PartView['kind'], status: PartView['status'], card: PartView['card']): PartView => ({
  kind,
  status,
  card,
});
const BOARD: Extract<CalculatorJson, { type: 'scoreboard' }> = {
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  ...SRC,
};

describe('partStatus', () => {
  it('says a part nobody wrote is not written, in amber', () => {
    expect(partStatus('setup', undefined, 0)).toEqual({ tone: 'warn', mark: 'alert', text: 'Not written' });
  });

  it('says a part the page cannot read is not written, and to discard it', () => {
    expect(partStatus('scoring', part('scoring', 'draft', null), 0)).toEqual({
      tone: 'warn',
      mark: 'alert',
      text: 'Not written: unreadable, discard it',
    });
  });

  it('says how many lines are too long, in amber, unless a quote was not found', () => {
    expect(partStatus('scoring', part('scoring', 'draft', scoring(12)), 0, 3)).toEqual({
      tone: 'warn',
      mark: 'alert',
      text: 'Draft: 12 rules, 3 too long',
    });
    expect(partStatus('scoring', part('scoring', 'draft', scoring(12)), 1, 3).text).toBe(
      'Draft: 12 rules, 1 quote not found',
    );
  });

  it('says nothing of the long lines of an approved part, which the owner kept', () => {
    expect(partStatus('scoring', part('scoring', 'approved', scoring(12)), 0, 3)).toEqual({
      tone: 'ok',
      mark: 'check',
      text: 'Approved: 12 rules',
    });
  });

  it('says a draft was written and every quote found, with an amber dot', () => {
    expect(partStatus('setup', part('setup', 'draft', setup(7)), 0)).toEqual({
      tone: 'warn',
      mark: 'dot',
      text: 'Draft: 7 steps',
    });
    expect(partStatus('scoring', part('scoring', 'draft', scoring(1)), 0).text).toBe('Draft: 1 rule');
  });

  it('says how many lines were left out when the quote was not found, in amber', () => {
    expect(partStatus('scoring', part('scoring', 'draft', scoring(4)), 1)).toEqual({
      tone: 'warn',
      mark: 'alert',
      text: 'Draft: 4 rules, 1 quote not found',
    });
    expect(partStatus('setup', part('setup', 'approved', setup(2)), 3).text).toBe(
      'Approved: 2 steps, 3 quotes not found',
    );
  });

  it('says an approved part is approved, in green', () => {
    expect(partStatus('setup', part('setup', 'approved', setup(2)), 0)).toEqual({
      tone: 'ok',
      mark: 'check',
      text: 'Approved: 2 steps',
    });
  });

  it('says what a calculator is, a draft with a dot and an approved one with a check, and that a custom one is needed with a diamond', () => {
    expect(partStatus('calculator', part('calculator', 'draft', BOARD), 0)).toEqual({
      tone: 'warn',
      mark: 'dot',
      text: 'Draft: Scoreboard',
    });
    expect(partStatus('calculator', part('calculator', 'approved', BOARD), 0).text).toBe('Approved: Scoreboard');
    expect(
      partStatus('calculator', part('calculator', 'draft', { type: 'needs-custom', reason: 'r', sources: [] }), 0),
    ).toEqual({ tone: 'plain', mark: 'diamond', text: 'Needs a custom calculator' });
  });

  it('marks a calculator that is a note like any part: amber dot as a draft, green check once approved', () => {
    const none: CalculatorJson = { type: 'none', why: 'A co-op.', sources: [] };
    expect(partStatus('calculator', part('calculator', 'draft', none), 0)).toEqual({
      tone: 'warn',
      mark: 'dot',
      text: 'Draft: No calculator',
    });
    expect(partStatus('calculator', part('calculator', 'approved', none), 0)).toEqual({
      tone: 'ok',
      mark: 'check',
      text: 'Approved: No calculator',
    });
  });
});

describe('calculatorInputs', () => {
  it('gives a scoreboard its end, winner, start and sign from the rules, with the page, and its names and scores from the players', () => {
    expect(calculatorInputs(BOARD)).toEqual([
      { text: 'Ends at 15', fromRules: true, note: null, sources: [{ book: 1, page: 4, quote: 'q' }] },
      { text: 'The highest total wins', fromRules: true, note: null, sources: [{ book: 1, page: 4, quote: 'q' }] },
      { text: 'Everyone starts at 0', fromRules: true, note: null, sources: [{ book: 1, page: 4, quote: 'q' }] },
      {
        text: 'A round cannot score below zero',
        fromRules: true,
        note: null,
        sources: [{ book: 1, page: 4, quote: 'q' }],
      },
      {
        text: 'Number of players, 2 to 6',
        fromRules: false,
        note: 'Chosen by the players; no setup card, so 2 to 6',
        sources: [],
      },
      { text: 'Players’ names', fromRules: false, note: 'Typed in by the players', sources: [] },
      {
        text: 'Each player’s score, every round',
        fromRules: false,
        note: 'Typed in by the players',
        sources: [],
      },
    ]);
  });

  it('gives the seats of the setup card, else two to six, and none to a team game', () => {
    const seats = calculatorInputs(BOARD, { min: 2, max: 4 }).find((i) => i.text.startsWith('Number of players'));
    expect(seats).toEqual({
      text: 'Number of players, 2 to 4',
      fromRules: false,
      note: 'Chosen by the players, within the setup card’s counts',
      sources: [],
    });
    const teams: PlayableCalculator = {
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
      turnSeconds: 30,
      ...SRC,
    };
    expect(calculatorInputs(teams, { min: 2, max: 4 }).some((i) => i.text.startsWith('Number of players'))).toBe(false);
  });

  it('says rounds before a target, and the other direction, start and sign', () => {
    const lines = calculatorInputs({
      ...BOARD,
      rounds: 1,
      direction: 'low',
      start: 50,
      negatives: true,
    }).map((i) => i.text);
    expect(lines.slice(0, 4)).toEqual([
      'Ends after 1 round',
      'The lowest total wins',
      'Everyone starts at 50',
      'A round can score below zero',
    ]);
    expect(calculatorInputs({ ...BOARD, target: null })[0].text).toBe('Has no end of its own');
    expect(calculatorInputs({ ...BOARD, target: 9, rounds: 3 })[0].text).toBe('Ends after 3 rounds');
  });

  it('gives a score sheet a line for each category: a rate worked out from the rules, the rest typed in', () => {
    const sheet: PlayableCalculator = {
      type: 'sheet',
      direction: 'low',
      categories: [
        {
          id: 'a',
          label: 'Eggs',
          rate: { count: 1, points: 1 },
          held: null,
          sources: [{ ...SRC.sources[0]!, page: 8 }],
        },
        {
          id: 'b',
          label: 'Unused food',
          rate: { count: 2, points: 1 },
          held: null,
          sources: [{ ...SRC.sources[0]!, page: 9 }],
        },
        { id: 'c', label: 'Bonus cards', rate: null, held: null, sources: [{ ...SRC.sources[0]!, page: 10 }] },
      ],
    };
    expect(calculatorInputs(sheet)).toEqual([
      { text: 'Eggs', fromRules: true, note: '1 egg = 1 pt', sources: [{ book: 1, page: 8, quote: 'q' }] },
      {
        text: 'Unused food',
        fromRules: true,
        note: '2 unused food = 1 pt',
        sources: [{ book: 1, page: 9, quote: 'q' }],
      },
      {
        text: 'Bonus cards',
        fromRules: false,
        note: 'Typed in by the players',
        sources: [{ book: 1, page: 10, quote: 'q' }],
      },
      { text: 'The lowest total wins', fromRules: true, note: 'From the scoring rules', sources: [] },
      {
        text: 'Number of players, 2 to 6',
        fromRules: false,
        note: 'Chosen by the players; no setup card, so 2 to 6',
        sources: [],
      },
      { text: 'Players’ names', fromRules: false, note: 'Typed in by the players', sources: [] },
    ]);
  });

  it('says which total wins on a score sheet, the highest or the lowest', () => {
    const sheet = (direction: 'high' | 'low'): PlayableCalculator => ({ type: 'sheet', direction, categories: [] });
    const wins = (direction: 'high' | 'low') =>
      calculatorInputs(sheet(direction)).find((i) => i.text.endsWith('total wins'))?.text;
    expect(wins('high')).toBe('The highest total wins');
    expect(wins('low')).toBe('The lowest total wins');
  });

  it('gives a team game its turn from the rules, or says a minute is used when the rules set none', () => {
    const teams = (turnSeconds: number | null): PlayableCalculator => ({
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
      turnSeconds,
      ...SRC,
    });
    expect(calculatorInputs(teams(45))[0]).toEqual({
      text: 'A turn lasts 45 seconds',
      fromRules: true,
      note: null,
      sources: [{ book: 1, page: 4, quote: 'q' }],
    });
    expect(calculatorInputs(teams(1))[0].text).toBe('A turn lasts 1 second');
    expect(calculatorInputs(teams(null))[0]).toEqual({
      text: 'A turn lasts a minute',
      fromRules: false,
      note: 'Not in the scoring rules, so a minute',
      sources: [],
    });
    expect(
      calculatorInputs(teams(45))
        .slice(1)
        .map((i) => i.fromRules),
    ).toEqual([false, false, false]);
  });
});

describe('calculatorInputs, for any card', () => {
  const source = fc.record({ book: fc.constant(1), page: fc.integer({ min: 1, max: 999 }), quote: fc.constant('q') });
  const sources = fc.array(source, { minLength: 1, maxLength: 3 });
  const category = fc.record({
    id: fc.uuid(),
    label: fc.string({ minLength: 1, maxLength: 40 }),
    rate: fc.option(fc.record({ count: fc.integer({ min: 1, max: 99 }), points: fc.integer({ min: -9, max: 99 }) }), {
      nil: null,
    }),
    held: fc.constant(null),
    sources: fc.array(
      fc.record({ book: fc.constant(1), page: fc.integer({ min: 1, max: 999 }), quote: fc.constant('q') }),
      {
        minLength: 1,
        maxLength: 3,
      },
    ),
  });
  const card: fc.Arbitrary<PlayableCalculator> = fc.oneof(
    fc.record({
      type: fc.constant('scoreboard' as const),
      target: fc.option(fc.integer({ min: 1, max: 999 }), { nil: null }),
      rounds: fc.option(fc.integer({ min: 1, max: 99 }), { nil: null }),
      direction: fc.constantFrom('high' as const, 'low' as const),
      start: fc.integer({ min: -99, max: 99 }),
      negatives: fc.boolean(),
      targetByCount: fc.constant(null),
      tokens: fc.constant(null),
      sources,
    }),
    fc.record({
      type: fc.constant('sheet' as const),
      direction: fc.constantFrom('high' as const, 'low' as const),
      categories: fc.array(category, { maxLength: 12 }),
    }),
    fc.record({
      type: fc.constant('teams' as const),
      target: fc.option(fc.integer({ min: 1, max: 99 }), { nil: null }),
      turnSeconds: fc.option(fc.integer({ min: 1, max: 600 }), { nil: null }),
      unit: fc.constant('points' as const),
      turns: fc.constant(3),
      turnsLabel: fc.constant('Turns each'),
      kinds: fc.constant<PointKindJson[]>([
        {
          id: 'points',
          label: 'Points',
          note: '1 point each',
          points: 1,
          to: 'self' as const,
          sources: [],
        },
      ]),
      names: fc.constant(null),
      bands: fc.constant(null),
      twoPlayer: fc.constant(null),
      sources,
    }),
  );

  it('never throws, names every line, and gives a chip only the page the card holds', async () => {
    await fc.assert(
      fc.property(card, (c) => {
        const inputs = calculatorInputs(c);
        expect(inputs.length).toBeGreaterThan(0);
        for (const i of inputs) {
          expect(i.text.length).toBeGreaterThan(0);
          // Each line says something under it: the rulebook's words, or a note.
          expect((i.note ?? '').length + i.sources.length).toBeGreaterThan(0);
          if (!i.fromRules)
            expect(i.note).toMatch(/^(Typed in by the players|Not in the scoring rules|Chosen by the players)/);
          for (const at of i.sources) expect(Number.isInteger(at.page) && at.page >= 1).toBe(true);
        }
      }),
    );
  });
});
