// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ordinal, places, tieNotes, type TieBreak } from '../utils/standings';

describe('places', () => {
  it('places by total, sharing a place and skipping the next', () => {
    expect(places([30, 50, 30, 10])).toEqual([2, 1, 2, 4]);
  });

  it('breaks a tie on each tie-break in turn', () => {
    const breaks: TieBreak[] = [
      { label: 'a', values: [1, 1, 0] },
      { label: 'b', values: [2, 5, 9] },
    ];
    expect(places([7, 7, 7], breaks)).toEqual([2, 1, 3]);
  });
});

describe('ordinal', () => {
  it('names places as English does, teens included', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '103rd',
    ]);
  });
});

describe('tieNotes', () => {
  const shown = (totals: number[]) => totals.map((t) => `${t} points`);

  it('says nothing when no two players share a total', () => {
    expect(tieNotes(['Ana', 'Ben'], shown([3, 4]), [3, 4], [])).toEqual([]);
  });

  it('says which tie-break settled a tie, showing each value as asked', () => {
    const card: TieBreak = { label: 'the card', values: [0, 1, 0], show: (v) => (v ? 'has it' : "doesn't") };
    expect(tieNotes(['Ana', 'Ben', 'Cy'], shown([9, 9, 4]), [9, 9, 4], [card])).toEqual([
      "Ana and Ben tie on 9 points, broken on the card: Ana doesn't, Ben has it.",
    ]);
  });

  it('names who still share a place after the tie-break', () => {
    const made: TieBreak = { label: 'tickets completed', values: [2, 2, 3] };
    expect(tieNotes(['Ana', 'Ben', 'Cy'], shown([5, 5, 5]), [5, 5, 5], [made])).toEqual([
      'Ana, Ben and Cy tie on 5 points, broken on tickets completed: Ana 2, Ben 2, Cy 3. Ana and Ben still share 2nd.',
    ]);
  });

  it('names only the players level with each other in each place, in order', () => {
    const made: TieBreak = { label: 'tickets completed', values: [3, 3, 2, 1] };
    expect(tieNotes(['A', 'B', 'C', 'D'], shown([5, 5, 5, 5]), [5, 5, 5, 5], [made])).toEqual([
      'A, B, C and D tie on 5 points, broken on tickets completed: A 3, B 3, C 2, D 1. A and B still share 1st.',
    ]);
    const pairs: TieBreak = { label: 'tickets completed', values: [3, 3, 1, 1] };
    expect(tieNotes(['A', 'B', 'C', 'D'], shown([5, 5, 5, 5]), [5, 5, 5, 5], [pairs])).toEqual([
      'A, B, C and D tie on 5 points, broken on tickets completed: A 3, B 3, C 1, D 1. A and B still share 1st. C and D still share 3rd.',
    ]);
  });

  it('says a tie no tie-break settles is shared', () => {
    const made: TieBreak = { label: 'tickets completed', values: [2, 2] };
    expect(tieNotes(['Ana', 'Ben'], shown([5, 5]), [5, 5], [made])).toEqual([
      'Ana and Ben tie on 5 points and every tie-break, so they share 1st place.',
    ]);
    expect(tieNotes(['Ana', 'Ben'], shown([5, 5]), [5, 5], [])).toEqual([
      'Ana and Ben tie on 5 points, so they share 1st place.',
    ]);
  });

  it('ends an unsettled tie as the game asks', () => {
    expect(
      tieNotes(
        ['Ana', 'Ben'],
        shown([5, 5]),
        [5, 5],
        [],
        (place) => `so they share ${place}, unless one of them had fewer turns`,
      ),
    ).toEqual(['Ana and Ben tie on 5 points, so they share 1st, unless one of them had fewer turns.']);
  });

  it('lists ties from the top', () => {
    expect(tieNotes(['A', 'B', 'C', 'D'], shown([1, 9, 1, 9]), [1, 9, 1, 9], []).map((n) => n.slice(0, 7))).toEqual([
      'B and D',
      'A and C',
    ]);
  });
});
