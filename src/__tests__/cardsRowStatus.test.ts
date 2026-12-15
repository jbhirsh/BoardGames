// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { partStatus, type PartView } from '../utils/cardsRow';
import type { CalculatorJson, ScoringJson, SetupCardJson } from '../data/gameCards';

// What the review sheet says under each part's name, and the inputs a calculator is given (#517).

const SRC = { book: 1, page: 4, quote: 'q' };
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
  rules: Array.from({ length: rules }, (_, i) => ({ id: `r${i}`, text: 'x', end: false, ...SRC })),
});
const part = (kind: PartView['kind'], status: PartView['status'], card: PartView['card']): PartView => ({
  kind,
  status,
  card,
});
const BOARD: Extract<CalculatorJson, { type: 'scoreboard' }> = {
  type: 'scoreboard',
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  source: SRC,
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

  it('says a draft was written and every quote found, in green', () => {
    expect(partStatus('setup', part('setup', 'draft', setup(7)), 0)).toEqual({
      tone: 'ok',
      mark: 'check',
      text: 'Written: 7 steps, all quotes found',
    });
    expect(partStatus('scoring', part('scoring', 'draft', scoring(1)), 0).text).toBe(
      'Written: 1 rule, all quotes found',
    );
  });

  it('says how many lines were left out when the quote was not found, in amber', () => {
    expect(partStatus('scoring', part('scoring', 'draft', scoring(4)), 1)).toEqual({
      tone: 'warn',
      mark: 'alert',
      text: 'Written: 4 rules, 1 quote not found',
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

  it('says what a calculator is in plain grey, and that a custom one is needed with a diamond', () => {
    expect(partStatus('calculator', part('calculator', 'draft', BOARD), 0)).toEqual({
      tone: 'plain',
      mark: null,
      text: 'Scoreboard, a total over rounds',
    });
    expect(partStatus('calculator', part('calculator', 'approved', BOARD), 0).text).toBe(
      'Approved: Scoreboard, a total over rounds',
    );
    expect(
      partStatus('calculator', part('calculator', 'draft', { type: 'needs-custom', reason: 'r', source: null }), 0),
    ).toEqual({ tone: 'plain', mark: 'diamond', text: 'Needs a custom calculator' });
  });

  it('says a calculator that is a note is not a failure', () => {
    const none: CalculatorJson = { type: 'none', why: 'A co-op.', source: null };
    expect(partStatus('calculator', part('calculator', 'draft', none), 0)).toMatchObject({
      tone: 'plain',
      mark: null,
      text: 'No calculator, rules card only',
    });
  });
});
