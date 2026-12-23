// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { euchreHand, scoreRounds, spadesHand } from '../utils/cardGameScores';
import { readHandsSave, scoreHand, scoreHands, type HandEntry } from '../utils/handScore';
import { EUCHRE, SPADES } from './helpers/handCards';

describe('scoreHand against the code the cards replace', () => {
  it('scores a Euchre hand as euchreHand does', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1 }),
        fc.integer({ min: 0, max: 5 }),
        fc.boolean(),
        (makers, tricks, alone) => {
          const { points } = scoreHand(EUCHRE, { hand: { makers, tricks, alone: alone ? 1 : 0 }, seats: [] }, {});
          const code = euchreHand(tricks, alone);
          const want: [number, number] = [0, 0];
          want[makers] = code.makers;
          want[1 - makers] = code.defenders;
          expect(points).toEqual(want);
        },
      ),
    );
  });

  it('scores a run of Spades hands as scoreRounds does, bags and penalties included', () => {
    const hand = fc.record({
      bids: fc.array(fc.integer({ min: 0, max: 13 }), { minLength: 4, maxLength: 4 }),
      tricks: fc.array(fc.integer({ min: 0, max: 13 }), { minLength: 4, maxLength: 4 }),
    });
    fc.assert(
      fc.property(fc.array(hand, { minLength: 1, maxLength: 8 }), (hands) => {
        const entries: HandEntry[] = hands.map((h) => ({
          hand: {},
          seats: h.bids.map((bid, i) => ({ bid, tricks: h.tricks[i]! })),
        }));
        const got = scoreHands(SPADES, entries);
        const want = scoreRounds(
          hands.map((h) => ({ game: 'spades' as const, bids: h.bids, tricks: h.tricks })),
          2,
        );
        expect(got.rows).toEqual(want.points);
        expect(got.totals).toEqual(want.totals);
      }),
    );
  });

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
    expect(points).toEqual([spadesHand([3, 2], [4, 2]).points, spadesHand([2, 3], [2, 3]).points]);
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
  it('never throws, whatever it is given', () => {
    fc.assert(fc.property(fc.anything(), fc.integer({ min: 0, max: 6 }), (v, n) => void readHandsSave(v, n)));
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
