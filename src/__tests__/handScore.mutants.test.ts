// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { HandCondition, HandRuleJson, HandTo, HandValue } from '../data/gameCards';
import { readHandsSave, scoreHand, scoreHands, type Hands, type HandEntry } from '../utils/handScore';

// utils/handScore.ts: each kind of rule, value, comparison and target of the hands interpreter,
// pinned by an exact answer on a small card made for the case.

const own = { sources: [] as never[] };
const cond = (a: HandValue, cmp: HandCondition['cmp'], b: HandValue): HandCondition => ({ a, cmp, b });
const rule = (r: Partial<HandRuleJson> & { for: HandRuleJson['for']; give: HandRuleJson['give'] }): HandRuleJson => ({
  id: 'r',
  when: [],
  counters: [],
  ...own,
  ...r,
});
const give = (to: HandTo, points: HandValue) => ({ to, points });
const card = (over: Partial<Hands> = {}): Hands => ({
  type: 'hands',
  sides: ['A', 'B'],
  seats: null,
  inputs: [],
  rules: [],
  counters: [],
  target: 10,
  rounds: null,
  direction: 'high',
  sources: [{ book: 1, page: 1, quote: 'q' }],
  ...over,
});
// The card's schema allows any number of seats a side, which the type's pairs don't say.
const sides2 = (s: [number[], number[]]) => s;
const SEATS = sides2([
  [1, 3],
  [2, 4],
]);
const seated = (over: Partial<Hands> = {}) => card({ seats: SEATS, ...over });
const hand = (h: Record<string, number> = {}, seats: Record<string, number>[] = []): HandEntry => ({ hand: h, seats });
const four = (...s: Record<string, number>[]) => s;

describe('values', () => {
  it('reads a hand input, and a missing one as zero', () => {
    const c = card({ rules: [rule({ for: 'hand', give: [give('other', 0), give({ pick: 'w' }, { in: 'n' })] })] });
    expect(scoreHand(c, hand({ w: 1, n: 7 }), {}).points).toEqual([0, 7]);
    expect(scoreHand(c, hand({ w: 0 }), {}).points).toEqual([0, 0]);
  });

  it('reads a seat input for the seat a seat rule is for, and a missing seat or input as zero', () => {
    const c = seated({ rules: [rule({ for: 'seat', give: [give('self', { in: 'n' })] })] });
    expect(scoreHand(c, hand({}, four({ n: 1 }, { n: 20 }, { n: 300 }, { n: 4000 })), {}).points).toEqual([301, 4020]);
    expect(scoreHand(c, hand({}, four({ n: 1 }, {}, { n: 300 })), {}).points).toEqual([301, 0]);
    // The hand holds a value of the same name, which a seat never reads.
    expect(scoreHand(c, hand({ n: 99 }, four({ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 })), {}).points).toEqual([4, 6]);
  });

  it('a hand rule reads the hand, never a seat', () => {
    const c = seated({ rules: [rule({ for: 'hand', give: [give({ pick: 'w' }, { in: 'n' })] })] });
    expect(scoreHand(c, hand({ w: 0, n: 5 }, four({ n: 100 }, { n: 100 }, { n: 100 }, { n: 100 })), {}).points).toEqual(
      [5, 0],
    );
  });

  it('adds, subtracts and multiplies, with the second operand taken from b', () => {
    const at = (op: '+' | '-' | '*') =>
      scoreHand(
        card({ rules: [rule({ for: 'hand', give: [give({ pick: 'w' }, { op, a: { in: 'x' }, b: { in: 'y' } })] })] }),
        hand({ w: 0, x: 7, y: 3 }),
        {},
      ).points[0];
    expect(at('+')).toBe(10);
    expect(at('-')).toBe(4);
    expect(at('*')).toBe(21);
  });

  it('nests arithmetic', () => {
    const v: HandValue = { op: '-', a: { op: '*', a: 3, b: { op: '+', a: 1, b: 1 } }, b: 4 };
    expect(
      scoreHand(card({ rules: [rule({ for: 'hand', give: [give({ pick: 'w' }, v)] })] }), hand({ w: 1 }), {}).points,
    ).toEqual([0, 2]);
  });

  it('sums an input over the seats of the side the rule is for', () => {
    const c = seated({ rules: [rule({ for: 'side', give: [give('self', { sum: 'n' })] })] });
    expect(scoreHand(c, hand({}, four({ n: 1 }, { n: 20 }, { n: 300 }, { n: 4000 })), {}).points).toEqual([301, 4020]);
  });

  it('sums a seat with no entry or input as zero', () => {
    const c = seated({ rules: [rule({ for: 'side', give: [give('self', { sum: 'n' })] })] });
    expect(scoreHand(c, hand({}, four({ n: 1 }, {}, { n: 300 })), {}).points).toEqual([301, 0]);
  });

  it('sums only the seats where every condition holds', () => {
    const where = [cond({ in: 'bid' }, '>', 0), cond({ in: 'n' }, '<', 100)];
    const c = seated({ rules: [rule({ for: 'side', give: [give('self', { sum: 'n', where })] })] });
    const seats = four({ bid: 1, n: 5 }, { bid: 0, n: 7 }, { bid: 1, n: 500 }, { bid: 2, n: 9 });
    // Side 0 is seats 1 and 3: the first holds both, the third fails the second. Side 1: only the fourth holds both.
    expect(scoreHand(c, hand({}, seats), {}).points).toEqual([5, 9]);
  });

  it('a where is checked at the seat being summed, and a sum is zero for a hand rule', () => {
    const c = seated({
      rules: [
        rule({
          for: 'hand',
          give: [give({ pick: 'w' }, { sum: 'n' }), give({ pick: 'w' }, { op: '+', a: 1, b: { sum: 'n' } })],
        }),
      ],
    });
    expect(scoreHand(c, hand({ w: 0 }, four({ n: 1 }, { n: 1 }, { n: 1 }, { n: 1 })), {}).points).toEqual([1, 0]);
  });
});

describe('comparisons', () => {
  // The rule gives 1 when `a cmp b` holds, with a at 2 and b at 1, 2 or 3.
  const holds = (cmp: HandCondition['cmp'], b: number) =>
    scoreHand(
      card({ rules: [rule({ for: 'hand', when: [cond({ in: 'a' }, cmp, b)], give: [give({ pick: 'w' }, 1)] })] }),
      hand({ w: 0, a: 2 }),
      {},
    ).points[0] === 1;
  it.each([
    ['<', [false, false, true]],
    ['<=', [false, true, true]],
    ['=', [false, true, false]],
    ['>=', [true, true, false]],
    ['>', [true, false, false]],
  ] as const)('%s against 1, 2 and 3 (a is 2)', (cmp, want) => {
    expect([holds(cmp, 1), holds(cmp, 2), holds(cmp, 3)]).toEqual(want);
  });

  it('compares the b side as a value too', () => {
    const c = card({
      rules: [rule({ for: 'hand', when: [cond(5, '>', { in: 'x' })], give: [give({ pick: 'w' }, 1)] })],
    });
    expect(scoreHand(c, hand({ w: 0, x: 4 }), {}).points).toEqual([1, 0]);
    expect(scoreHand(c, hand({ w: 0, x: 5 }), {}).points).toEqual([0, 0]);
  });

  it('needs every condition of a rule to hold', () => {
    const c = card({
      rules: [
        rule({
          for: 'hand',
          when: [cond({ in: 'a' }, '>', 0), cond({ in: 'b' }, '>', 0)],
          give: [give({ pick: 'w' }, 1)],
        }),
      ],
    });
    expect(scoreHand(c, hand({ w: 0, a: 1, b: 1 }), {}).points).toEqual([1, 0]);
    expect(scoreHand(c, hand({ w: 0, a: 1, b: 0 }), {}).points).toEqual([0, 0]);
    expect(scoreHand(c, hand({ w: 0, a: 0, b: 1 }), {}).points).toEqual([0, 0]);
  });
});

describe('who a rule gives to', () => {
  const run = (to: HandTo, forKind: 'hand' | 'side' | 'seat', h: Record<string, number> = {}) =>
    scoreHand(seated({ rules: [rule({ for: forKind, give: [give(to, 5)] })] }), hand(h, four({}, {}, {}, {})), {})
      .points;
  it('self is the side a side rule is for, and the side of the seat for a seat rule', () => {
    expect(run('self', 'side')).toEqual([5, 5]);
    expect(run('self', 'seat')).toEqual([10, 10]);
  });
  it('other is the side against, and nobody for a hand rule', () => {
    expect(run('other', 'side')).toEqual([5, 5]);
    const c = seated({ rules: [rule({ for: 'seat', give: [give('other', 5)] })] });
    expect(scoreHand(c, hand({}, four({}, {}, {}, {})), {}).points).toEqual([10, 10]);
    expect(run('self', 'hand')).toEqual([0, 0]);
    expect(run('other', 'hand')).toEqual([0, 0]);
  });
  it('other and self differ: a rule for one seat gives to the other side', () => {
    const c = seated({
      rules: [rule({ for: 'seat', when: [cond({ in: 'n' }, '>', 0)], give: [give('other', { in: 'n' })] })],
    });
    expect(scoreHand(c, hand({}, four({ n: 3 }, {}, {}, {})), {}).points).toEqual([0, 3]);
    expect(scoreHand(c, hand({}, four({}, { n: 4 }, {}, {})), {}).points).toEqual([4, 0]);
  });
  it('pick is the side an input names, and nobody when it names none', () => {
    expect(run({ pick: 'w' }, 'hand', { w: 0 })).toEqual([5, 0]);
    expect(run({ pick: 'w' }, 'hand', { w: 1 })).toEqual([0, 5]);
    expect(run({ pick: 'w' }, 'hand', { w: 2 })).toEqual([0, 0]);
    expect(run({ pick: 'w' }, 'hand', { w: -1 })).toEqual([0, 0]);
    expect(run({ pick: 'w' }, 'hand', {})).toEqual([0, 0]);
  });
  it('otherThan is the side an input does not name, and nobody when it names none', () => {
    expect(run({ otherThan: 'w' }, 'hand', { w: 0 })).toEqual([0, 5]);
    expect(run({ otherThan: 'w' }, 'hand', { w: 1 })).toEqual([5, 0]);
    expect(run({ otherThan: 'w' }, 'hand', { w: 2 })).toEqual([0, 0]);
    expect(run({ otherThan: 'w' }, 'hand', { w: -1 })).toEqual([0, 0]);
    expect(run({ otherThan: 'w' }, 'hand', {})).toEqual([0, 0]);
  });
  it('gives to several sides in one rule, adding to what is there', () => {
    const c = card({
      rules: [
        rule({ for: 'hand', give: [give({ pick: 'w' }, 2), give({ pick: 'w' }, 3), give({ otherThan: 'w' }, 7)] }),
      ],
    });
    expect(scoreHand(c, hand({ w: 0 }), {}).points).toEqual([5, 7]);
  });
});

describe('which rule scores', () => {
  it('is the first of its kind whose conditions hold, and only that one', () => {
    const c = card({
      rules: [
        rule({ for: 'hand', when: [cond({ in: 'a' }, '>', 5)], give: [give({ pick: 'w' }, 100)] }),
        rule({ for: 'side', give: [give('self', 1000)] }),
        rule({ for: 'hand', when: [cond({ in: 'a' }, '>', 1)], give: [give({ pick: 'w' }, 10)] }),
        rule({ for: 'hand', give: [give({ pick: 'w' }, 1)] }),
      ],
    });
    expect(scoreHand(c, hand({ w: 0, a: 9 }), {}).points).toEqual([1100, 1000]);
    expect(scoreHand(c, hand({ w: 0, a: 3 }), {}).points).toEqual([1010, 1000]);
    expect(scoreHand(c, hand({ w: 0, a: 0 }), {}).points).toEqual([1001, 1000]);
  });

  it('scores every seat, then each side, then the hand, each once, a seat rule for every seat', () => {
    const c = seated({
      rules: [
        rule({ for: 'seat', give: [give('self', 1)] }),
        rule({ for: 'side', give: [give('self', 100)] }),
        rule({ for: 'hand', give: [give({ pick: 'w' }, 10000)] }),
      ],
    });
    // Two seats a side.
    expect(scoreHand(c, hand({ w: 1 }, four({}, {}, {}, {})), {}).points).toEqual([102, 10102]);
  });

  it('splits the seats between sides by the card, not by their order', () => {
    const c = card({
      seats: sides2([[2], [1, 3]]),
      rules: [rule({ for: 'seat', give: [give('self', { in: 'n' })] })],
    });
    expect(scoreHand(c, hand({}, [{ n: 1 }, { n: 10 }, { n: 100 }]), {}).points).toEqual([10, 101]);
  });

  it('a seat rule scores no seat for a card with none', () => {
    const c = card({ rules: [rule({ for: 'seat', give: [give({ pick: 'w' }, 5)] })] });
    expect(scoreHand(c, hand({ w: 0 }, [{}, {}]), {}).points).toEqual([0, 0]);
  });
});

describe('counters', () => {
  const bags = { id: 'bags', label: 'Bags', at: 10, points: -100 };
  const adding = (add: HandValue, forKind: 'seat' | 'side' | 'hand' = 'side') =>
    seated({
      rules: [rule({ for: forKind, give: [], counters: [{ id: 'bags', add }] })],
      counters: [bags],
    });

  it('a rule adds to the counter of the side it scored for', () => {
    const { carry, points } = scoreHand(
      adding({ in: 'n' }, 'seat'),
      hand({}, four({ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 })),
      {},
    );
    expect(carry).toEqual({ bags: [4, 6] });
    expect(points).toEqual([0, 0]);
  });

  it('a side rule adds to its own side, and a hand rule to none', () => {
    expect(scoreHand(adding(3), hand(), {}).carry).toEqual({ bags: [3, 3] });
    expect(scoreHand(adding(3, 'hand'), hand(), {}).carry).toEqual({ bags: [0, 0] });
  });

  it('adds to what was carried, and does not change the carry it was given', () => {
    const before = { bags: [4, 1] as [number, number] };
    const { carry } = scoreHand(adding(2), hand(), before);
    expect(carry).toEqual({ bags: [6, 3] });
    expect(before).toEqual({ bags: [4, 1] });
    expect(carry.bags).not.toBe(before.bags);
  });

  it('ignores a counter the card does not declare', () => {
    const c = seated({
      rules: [rule({ for: 'side', give: [], counters: [{ id: 'nope', add: 5 }] })],
      counters: [bags],
    });
    expect(scoreHand(c, hand(), {}).carry).toEqual({ bags: [0, 0] });
  });

  it('drops by its number when it reaches it, giving its points', () => {
    const { carry, points } = scoreHand(adding(10), hand(), {});
    expect(carry).toEqual({ bags: [0, 0] });
    expect(points).toEqual([-100, -100]);
  });

  it('keeps what is under its number, and gives nothing', () => {
    const { carry, points } = scoreHand(adding(9), hand(), {});
    expect(carry).toEqual({ bags: [9, 9] });
    expect(points).toEqual([0, 0]);
  });

  it('drops as many times as it reaches its number', () => {
    const { carry, points } = scoreHand(adding(25), hand(), { bags: [5, 0] });
    expect(carry).toEqual({ bags: [0, 5] });
    expect(points).toEqual([-300, -200]);
  });

  it('a counter is kept for each side apart, and one with a positive number gives a bonus', () => {
    const c = card({
      rules: [rule({ for: 'hand', give: [], counters: [] })],
      counters: [{ id: 'a', label: 'A', at: 3, points: 5 }],
    });
    expect(scoreHand(c, hand(), { a: [7, 2] })).toEqual({ points: [10, 0], carry: { a: [1, 2] } });
  });

  it('a counter the carry lacks starts at nothing, and several counters are each their own', () => {
    const c = card({
      counters: [
        { id: 'a', label: 'A', at: 2, points: 1 },
        { id: 'b', label: 'B', at: 5, points: 10 },
      ],
    });
    expect(scoreHand(c, hand(), { b: [6, 12] })).toEqual({
      points: [10, 20],
      carry: { a: [0, 0], b: [1, 2] },
    });
  });

  it('keeps counters of the card only', () => {
    expect(scoreHand(card(), hand(), { old: [1, 1] }).carry).toEqual({});
  });
});

describe('a card with no seats', () => {
  it('scores a side rule with a sum over seats there are none of as nothing', () => {
    const c = card({ rules: [rule({ for: 'side', give: [give('self', { op: '+', a: 1, b: { sum: 'n' } })] })] });
    expect(scoreHand(c, hand({}, [{ n: 5 }]), {}).points).toEqual([1, 1]);
  });
});

describe('scoreHands', () => {
  it('is nothing for no hands', () => {
    expect(scoreHands(card(), [])).toEqual({ rows: [], totals: [0, 0], carry: {} });
  });
  it('lists each hand’s points, totals them, and carries counters from hand to hand', () => {
    const c = seated({
      rules: [rule({ for: 'side', give: [give('self', 1)], counters: [{ id: 'bags', add: 4 }] })],
      counters: [{ id: 'bags', label: 'Bags', at: 10, points: -100 }],
    });
    const hands = [hand({}, four({}, {}, {}, {})), hand({}, four({}, {}, {}, {})), hand({}, four({}, {}, {}, {}))];
    expect(scoreHands(c, hands)).toEqual({
      rows: [
        [1, 1],
        [1, 1],
        [-99, -99],
      ],
      totals: [-97, -97],
      carry: { bags: [2, 2] },
    });
  });
  it('adds each side on its own', () => {
    const c = card({ rules: [rule({ for: 'hand', give: [give({ pick: 'w' }, 3)] })] });
    expect(scoreHands(c, [hand({ w: 0 }), hand({ w: 1 }), hand({ w: 1 })])).toMatchObject({ totals: [3, 6] });
  });
});

describe('readHandsSave', () => {
  const e = { hand: { w: 1 }, seats: [{ n: 1 }, { n: 2 }] };
  const good = { names: ['A', 'B'], rounds: [e], started: false };
  it('reads started either way, and returns what it read', () => {
    expect(readHandsSave(good, 2)).toEqual(good);
    expect(readHandsSave({ ...good, started: true }, 2)?.started).toBe(true);
    expect(readHandsSave({ names: ['A', 'B'], rounds: [], started: true }, 2)).toEqual({
      names: ['A', 'B'],
      rounds: [],
      started: true,
    });
  });
  it('drops extra keys', () => {
    expect(readHandsSave({ ...good, extra: 1 }, 2)).toEqual(good);
  });
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'x'],
    ['an array of names that is too long', { ...good, names: ['A', 'B', 'C'] }],
    ['an array of names that is too short', { ...good, names: ['A'] }],
    ['names that is not an array', { ...good, names: { length: 2 } }],
    ['a name that is not text', { ...good, names: ['A', 2] }],
    ['rounds that is not an array', { ...good, rounds: {} }],
    ['no rounds', { names: good.names, started: false }],
    ['started that is not a boolean', { ...good, started: 1 }],
    ['no started', { names: good.names, rounds: [] }],
    ['a round that is null', { ...good, rounds: [e, null] }],
    ['a round that is text', { ...good, rounds: ['x'] }],
    ['a hand that is null', { ...good, rounds: [{ hand: null, seats: e.seats }] }],
    ['a hand that is a number', { ...good, rounds: [{ hand: 5, seats: e.seats }] }],
    ['a hand that is text', { ...good, rounds: [{ hand: 'ab', seats: e.seats }] }],
    ['a seat that is a number', { ...good, rounds: [{ hand: {}, seats: [{}, 7] }] }],
    ['a hand that is an array', { ...good, rounds: [{ hand: [], seats: e.seats }] }],
    ['a hand with a non-integer', { ...good, rounds: [{ hand: { w: 0.5 }, seats: e.seats }] }],
    ['a hand with a string', { ...good, rounds: [{ hand: { w: '1' }, seats: e.seats }] }],
    ['seats that is not an array', { ...good, rounds: [{ hand: {}, seats: {} }] }],
    ['no seats', { ...good, rounds: [{ hand: {} }] }],
    ['a seat list of the wrong length', { ...good, rounds: [{ hand: {}, seats: [{}] }] }],
    ['a seat that is null', { ...good, rounds: [{ hand: {}, seats: [{}, null] }] }],
    ['a seat that is an array', { ...good, rounds: [{ hand: {}, seats: [{}, []] }] }],
    ['a seat with a non-integer', { ...good, rounds: [{ hand: {}, seats: [{}, { a: 1.5 }] }] }],
    ['one bad round after a good one', { ...good, rounds: [e, { hand: { w: 0.5 }, seats: e.seats }] }],
    ['one bad round before a good one', { ...good, rounds: [{ hand: { w: 0.5 }, seats: e.seats }, e] }],
  ])('refuses %s', (_, bad) => {
    expect(readHandsSave(bad, 2)).toBeNull();
  });
  it('reads a negative integer and zero', () => {
    const r = { hand: { w: -3, z: 0 }, seats: [{}, {}] };
    expect(readHandsSave({ ...good, rounds: [r] }, 2)?.rounds).toEqual([r]);
  });
  it('reads a card with no seats: a name for each side and a round with no seats', () => {
    const r = { hand: { w: 1 }, seats: [] };
    expect(readHandsSave({ names: [], rounds: [r], started: true }, 0)).toBeNull();
    expect(readHandsSave({ names: ['A', 'B'], rounds: [r], started: true }, 0)).toEqual({
      names: ['A', 'B'],
      rounds: [r],
      started: true,
    });
    expect(readHandsSave({ names: [], rounds: [{ hand: {}, seats: [{}] }], started: true }, 0)).toBeNull();
  });
});
