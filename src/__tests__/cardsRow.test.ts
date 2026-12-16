// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { calculatorInputs, partSummary } from '../utils/cardsRow';
import type { CalculatorJson } from '../data/gameCards';

// utils/cardsRow.ts (#517): the line each Score Calculator type has under its name in the review
// sheet, and what a scoreboard card sets.

const SRC = { book: 1, page: 1, quote: 'q' };
type Board = Extract<CalculatorJson, { type: 'scoreboard' }>;
const board = (over: Partial<Board> = {}): Board => ({
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: null,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  source: SRC,
  ...over,
});

describe('partSummary, by calculator type', () => {
  it('says each type in its own words', () => {
    expect(partSummary('calculator', board())).toBe('Scoreboard');
    expect(
      partSummary('calculator', {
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
            book: null,
            page: null,
            quote: null,
          },
        ],
        names: null,
        bands: null,
        twoPlayer: null,
        target: null,
        turnSeconds: null,
        source: SRC,
      }),
    ).toBe('Two teams');
    expect(partSummary('calculator', { type: 'none', why: 'A co-op.', source: null })).toBe('No calculator');
    expect(partSummary('calculator', { type: 'needs-custom', reason: 'r', source: null })).toBe(
      'Needs a custom calculator',
    );
  });

  it('says a score sheet in its own words', () => {
    const category = { id: 'a', label: 'a', rate: null, held: null, ...SRC };
    expect(partSummary('calculator', { type: 'sheet', direction: 'high', categories: [category] })).toBe('Score sheet');
  });

  it('counts the steps and rules of the other parts, one of them in the singular', () => {
    const line = { id: 'a', text: ['x'], counts: null, level: null, starts: false, ...SRC };
    expect(partSummary('setup', { counts: [2], levels: false, lines: [line] })).toBe('1 step');
    expect(partSummary('setup', { counts: [2], levels: false, lines: [line, line] })).toBe('2 steps');
    const rule = { id: 'a', text: 'x', end: false, counts: null, ...SRC };
    expect(partSummary('scoring', { rules: [rule] })).toBe('1 rule');
    expect(partSummary('scoring', { rules: [rule, rule] })).toBe('2 rules');
  });
});

describe('calculatorInputs, for a scoreboard', () => {
  const texts = (over: Partial<Board> = {}) => calculatorInputs(board(over)).map((i) => i.text);

  it('says how the game ends: after its rounds, at its target, or by itself never', () => {
    expect(texts({ rounds: 1, target: 10 })[0]).toBe('Ends after 1 round');
    expect(texts({ rounds: 3 })[0]).toBe('Ends after 3 rounds');
    expect(texts({ target: 10 })[0]).toBe('Ends at 10');
    expect(texts({ target: 0 })[0]).toBe('Ends at 0');
    expect(texts()[0]).toBe('Has no end of its own');
  });

  it('says who wins, the start, and whether a round can go below zero', () => {
    expect(texts().slice(0, 4)).toEqual([
      'Has no end of its own',
      'The highest total wins',
      'Everyone starts at 0',
      'A round cannot score below zero',
    ]);
    expect(texts({ direction: 'low', start: 50, negatives: true }).slice(0, 4)).toEqual([
      'Has no end of its own',
      'The lowest total wins',
      'Everyone starts at 50',
      'A round can score below zero',
    ]);
    expect(texts({ start: -5 })).toContain('Everyone starts at -5');
  });
});
