// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { readHandsSave, scoreHand } from '../utils/handScore';
import { EUCHRE, SPADES } from './helpers/handCards';

describe('scoreHand with the card games’ cards', () => {
  it('a made Spades contract scores 10 a trick bid and 1 a bag', () => {
    const { points, carry } = scoreHand(
      SPADES,
      {
        hand: {},
        seats: [
          { bid: 3, tricks: 4 },
          { bid: 2, tricks: 2 },
          { bid: 2, tricks: 2 },
          { bid: 3, tricks: 3 },
        ],
      },
      {},
    );
    expect(points).toEqual([51, 50]);
    expect(carry.bags).toEqual([1, 0]);
  });

  it('reads an input left out as zero: four seats with no bid and no tricks all made nil', () => {
    expect(scoreHand(SPADES, { hand: {}, seats: [{}, {}, {}, {}] }, {}).points).toEqual([200, 200]);
  });

  it('gives no points when no rule matches', () => {
    expect(
      scoreHand({ ...EUCHRE, rules: [] }, { hand: { makers: 0, tricks: 4, alone: 0 }, seats: [] }, {}).points,
    ).toEqual([0, 0]);
  });
});

describe('readHandsSave', () => {
  const entry = { hand: { makers: 0 }, seats: [{ bid: 1 }, { bid: 2 }] };
  it('reads what the pad writes, for the seats of the card', () => {
    const saved = { names: ['A', 'B'], rounds: [entry], started: true };
    expect(readHandsSave(saved, 2)).toEqual(saved);
  });
  it('reads the saved game of a card with no seats', () => {
    expect(
      readHandsSave({ names: ['A', 'B'], rounds: [{ hand: { makers: 1 }, seats: [] }], started: true }, 0),
    ).not.toBeNull();
  });
  it('refuses anything else', () => {
    for (const bad of [
      null,
      7,
      { names: 'AB', rounds: [], started: true },
      { names: ['A'], rounds: [], started: true },
      { names: [1, 2], rounds: [], started: true },
      { names: ['A', 'B'], rounds: 'x', started: true },
      { names: ['A', 'B'], rounds: [], started: 'yes' },
      { names: ['A', 'B'], rounds: [null], started: true },
      { names: ['A', 'B'], rounds: [{ hand: { a: 1.5 }, seats: [{}, {}] }], started: true },
      { names: ['A', 'B'], rounds: [{ hand: [], seats: [{}, {}] }], started: true },
      { names: ['A', 'B'], rounds: [{ hand: {}, seats: [{}] }], started: true },
      { names: ['A', 'B'], rounds: [{ hand: {}, seats: [{}, { a: 'x' }] }], started: true },
    ])
      expect(readHandsSave(bad, 2)).toBeNull();
  });
  it('never throws, whatever it is given', async () => {
    await fc.assert(
      fc.property(fc.anything(), fc.integer({ min: 0, max: 6 }), (v, n) => {
        expect(() => readHandsSave(v, n)).not.toThrow();
      }),
    );
  });
});

describe('counters with a large value', () => {
  it('drop by their number in one step, however large the value', () => {
    const card = { ...SPADES, counters: [{ id: 'bags', label: 'Bags', at: 2, points: 3 }] };
    const entry = { hand: {}, seats: [] };
    const { carry } = scoreHand({ ...card, rules: [] }, entry, { bags: [1_000_000_001, 0] });
    expect(carry.bags).toEqual([1, 0]);
  });
});
