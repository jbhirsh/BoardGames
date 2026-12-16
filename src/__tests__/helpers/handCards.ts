// Euchre's and Spades' scoring as `hands` calculator cards (data/gameCards.ts), written to say what
// utils/cardGameScores.ts does, which the parity tests hold them to. Not rulebook-cited (book, page
// and quote null): the pads' own rules are the rulebook's, said in the Scoring Rules card.
import type { CalculatorJson, HandCondition, HandRuleJson } from '../../data/gameCards';

export type HandsCard = Extract<CalculatorJson, { type: 'hands' }>;

const own = { book: null, page: null, quote: null } as const;
const source = { book: 1, page: 1, quote: 'Sample.' };
const cond = (a: HandCondition['a'], cmp: HandCondition['cmp'], b: HandCondition['b']): HandCondition => ({
  a,
  cmp,
  b,
});
const rule = (
  r: Omit<HandRuleJson, 'book' | 'page' | 'quote' | 'counters'> & { counters?: HandRuleJson['counters'] },
): HandRuleJson => ({
  ...own,
  counters: [],
  ...r,
});

export const EUCHRE: HandsCard = {
  type: 'hands',
  sides: ['Team 1', 'Team 2'],
  seats: null,
  inputs: [
    { id: 'makers', kind: 'pick', label: 'Who chose trump?', per: 'hand', min: 0, max: 1 },
    { id: 'tricks', kind: 'number', label: 'Tricks they took', per: 'hand', min: 0, max: 5 },
    { id: 'alone', kind: 'tick', label: 'One of them went alone', per: 'hand', min: 0, max: 1 },
  ],
  rules: [
    rule({
      id: 'euchred',
      for: 'hand',
      when: [cond({ in: 'tricks' }, '<', 3)],
      give: [{ to: { otherThan: 'makers' }, points: 2 }],
    }),
    rule({
      id: 'alone',
      for: 'hand',
      when: [cond({ in: 'tricks' }, '=', 5), cond({ in: 'alone' }, '=', 1)],
      give: [{ to: { pick: 'makers' }, points: 4 }],
    }),
    rule({
      id: 'march',
      for: 'hand',
      when: [cond({ in: 'tricks' }, '=', 5)],
      give: [{ to: { pick: 'makers' }, points: 2 }],
    }),
    rule({ id: 'made', for: 'hand', when: [], give: [{ to: { pick: 'makers' }, points: 1 }] }),
  ],
  counters: [],
  target: 10,
  rounds: null,
  direction: 'high',
  source,
};

export const SPADES: HandsCard = {
  type: 'hands',
  sides: ['Players 1 and 3', 'Players 2 and 4'],
  seats: [
    [1, 3],
    [2, 4],
  ],
  inputs: [
    { id: 'bid', kind: 'number', label: 'Bid', per: 'seat', min: 0, max: 13 },
    { id: 'tricks', kind: 'number', label: 'Tricks', per: 'seat', min: 0, max: 13 },
  ],
  rules: [
    rule({
      id: 'nil-made',
      for: 'seat',
      when: [cond({ in: 'bid' }, '=', 0), cond({ in: 'tricks' }, '=', 0)],
      give: [{ to: 'self', points: 100 }],
    }),
    rule({
      id: 'nil-failed',
      for: 'seat',
      when: [cond({ in: 'bid' }, '=', 0)],
      give: [{ to: 'self', points: -100 }],
      counters: [{ id: 'bags', add: { in: 'tricks' } }],
    }),
    rule({
      id: 'made',
      for: 'side',
      when: [
        cond({ sum: 'bid' }, '>', 0),
        cond({ sum: 'tricks', where: [cond({ in: 'bid' }, '>', 0)] }, '>=', { sum: 'bid' }),
      ],
      give: [
        {
          to: 'self',
          points: {
            op: '+',
            a: { op: '*', a: 10, b: { sum: 'bid' } },
            b: { op: '-', a: { sum: 'tricks', where: [cond({ in: 'bid' }, '>', 0)] }, b: { sum: 'bid' } },
          },
        },
      ],
      counters: [
        {
          id: 'bags',
          add: { op: '-', a: { sum: 'tricks', where: [cond({ in: 'bid' }, '>', 0)] }, b: { sum: 'bid' } },
        },
      ],
    }),
    rule({
      id: 'short',
      for: 'side',
      when: [cond({ sum: 'bid' }, '>', 0)],
      give: [{ to: 'self', points: { op: '*', a: -10, b: { sum: 'bid' } } }],
    }),
  ],
  counters: [{ id: 'bags', label: 'Bags', at: 10, points: -100 }],
  target: 500,
  rounds: null,
  direction: 'high',
  source,
};
