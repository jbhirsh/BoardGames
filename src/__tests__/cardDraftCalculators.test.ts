// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  cardsFrom,
  DRAFT_KINDS,
  parseCards,
  sentenceProblem,
  verifyCards,
  type DraftKind,
} from '../../api/_lib/cardDraft';
import type { DraftReply } from '../../api/_lib/writeUp';
import { storedCard } from '../../api/_lib/storedCard';
import type { WriteUpSource } from '../../api/_lib/writeUp';

// The richer calculators a draft can hold (api/_lib/cardDraft.ts): a scoreboard's target for each count, a
// held box, a team game's kinds of point, the categories calculator and the hands calculator.

const BOOK = [
  '[Page 1]',
  'The game is played to 10 points with 3 or 4 players, and to 8 points with 5 or 6 players.',
  'Each token you hold at the end of the game is worth 1 point.',
  'A team scores 1 point for each card guessed and loses 1 point for each card it skips.',
  'Each team takes 3 turns of 60 seconds in the first round and the first team to reach 30 points wins; 20 is great, 1 is poor, 2 is fair, 5 is low, 6 is odd and 100000 is the limit.',
  'Each player takes one card from every category and the first to hold one of each wins, for 1 to 20 players or 3 to 8 or 4.',
  'The side that took the bid scores 1 point for each trick it takes above six.',
  'A side that does not take enough tricks scores nothing and the other side scores 2 points.',
].join('\n');
const SRC: WriteUpSource = { name: 'Test', players: '2–6', dur: null, description: 'A game.', rulebooks: [BOOK] };
const at = (quote: string) => ({ book: 1, page: 1, quote });
const Q_TARGET = 'The game is played to 10 points with 3 or 4 players, and to 8 points with 5 or 6 players.';
const Q_TOKEN = 'Each token you hold at the end of the game is worth 1 point.';
const Q_GUESS = 'A team scores 1 point for each card guessed and loses 1 point for each card it skips.';
const Q_TURNS =
  'Each team takes 3 turns of 60 seconds in the first round and the first team to reach 30 points wins; 20 is great, 1 is poor, 2 is fair, 5 is low, 6 is odd and 100000 is the limit.';
const Q_CATS =
  'Each player takes one card from every category and the first to hold one of each wins, for 1 to 20 players or 3 to 8 or 4.';
const Q_BID = 'The side that took the bid scores 1 point for each trick it takes above six.';
const Q_FAIL = 'A side that does not take enough tricks scores nothing and the other side scores 2 points.';

const BASE = {
  type: 'scoreboard',
  why: '',
  reason: '',
  target: 10,
  rounds: null,
  turnSeconds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  categories: [],
  sources: [at(Q_TARGET)],
};
const run = (over: Record<string, unknown>) => {
  const kinds: DraftKind[] = ['calculator'];
  const parsed = parseCards(JSON.stringify({ calculator: { ...BASE, ...over } }), kinds);
  if ('refused' in parsed) throw new Error(parsed.refused);
  return verifyCards(parsed, SRC, kinds);
};
const card = (over: Record<string, unknown>) => run(over).cards.calculator;

describe('an answer from before the richer calculators', () => {
  it('still reads, every new field empty', () => {
    expect(DRAFT_KINDS).toContain('calculator');
    expect(card({})).toMatchObject({ type: 'scoreboard', targetByCount: null, tokens: null });
  });
});

describe('a scoreboard’s target for each count', () => {
  it('keeps the counts the rulebook names, in order', () => {
    expect(
      card({
        targetByCount: [
          { players: 5, target: 8 },
          { players: 3, target: 10 },
        ],
      }),
    ).toMatchObject({
      targetByCount: [
        { players: 3, target: 10 },
        { players: 5, target: 8 },
      ],
    });
  });
  it('drops a count that is out of range, and all of them when one count repeats or none is left', () => {
    expect(card({ targetByCount: [{ players: 0, target: 8 }] })).toMatchObject({ targetByCount: null });
    expect(card({ targetByCount: [{ players: 21, target: 8 }] })).toMatchObject({ targetByCount: null });
    expect(card({ targetByCount: [{ players: 3, target: 0 }] })).toMatchObject({ targetByCount: null });
    expect(
      card({
        targetByCount: [
          { players: 3, target: 10 },
          { players: 3, target: 9 },
        ],
      }),
    ).toMatchObject({ targetByCount: null });
  });
});

describe('a score sheet’s held box', () => {
  const box = (over: Record<string, unknown>) => ({
    label: 'Tokens',
    count: null,
    points: null,
    held: 1,
    sources: [at(Q_TOKEN)],
    ...over,
  });
  it('keeps a held box beside the rate and typed boxes', () => {
    expect(card({ type: 'sheet', sources: [], categories: [box({})] })).toMatchObject({
      categories: [{ label: 'Tokens', rate: null, held: 1 }],
    });
  });
  it('drops a box that is a rate and held, or held below one', () => {
    for (const over of [{ count: 3, points: 1 }, { held: 0 }]) {
      const out = run({ type: 'sheet', sources: [], categories: [box(over)] });
      expect(out.missing).toEqual(['calculator']);
      expect(out.unsourced[0]?.text).toBe('Tokens');
    }
  });
});

describe('a team game’s calculator', () => {
  const kinds = [
    { label: 'Guessed', note: '1 point each', points: 1, to: 'self', sources: [at(Q_GUESS)] },
    { label: 'Skipped', note: '1 point off', points: 1, to: 'minus', sources: [at(Q_GUESS)] },
  ];
  const teams = (over: Record<string, unknown> = {}) => ({
    type: 'teams',
    target: 30,
    turnSeconds: 60,
    unit: 'cards',
    turns: 3,
    turnsLabel: ' Turns ',
    teamNames: [' Glad ', 'Mad'],
    pointKinds: kinds,
    bands: [
      { from: 20, name: 'Great' },
      { from: 0, name: 'Fair' },
    ],
    sources: [at(Q_TURNS)],
    ...over,
  });
  it('keeps the rulebook’s kinds, names, turns and ratings', () => {
    expect(card(teams())).toEqual({
      type: 'teams',
      target: 30,
      turnSeconds: 60,
      unit: 'cards',
      turns: 3,
      turnsLabel: 'Turns',
      kinds: [
        { id: 'k1', label: 'Guessed', note: '1 point each', points: 1, to: 'self', sources: [at(Q_GUESS)] },
        { id: 'k2', label: 'Skipped', note: '1 point off', points: 1, to: 'minus', sources: [at(Q_GUESS)] },
      ],
      names: ['Glad', 'Mad'],
      bands: [
        { from: 0, name: 'Fair' },
        { from: 20, name: 'Great' },
      ],
      twoPlayer: null,
      sources: [at(Q_TURNS)],
    });
  });
  it('falls back to one plain kind, Team 1 and Team 2, and the usual turns when none is given', () => {
    expect(
      card(teams({ unit: null, turns: null, turnsLabel: '', teamNames: [], pointKinds: [], bands: [] })),
    ).toMatchObject({
      unit: 'points',
      turns: 3,
      turnsLabel: 'Turns each',
      kinds: [{ id: 'points', label: 'Points', to: 'self', sources: [] }],
      names: null,
      bands: null,
    });
  });
  it('keeps a kind whose quote stops short of its full stop, as a calculator’s may', () => {
    const cut = at('A team scores 1 point for each card guessed and loses 1 point for each card it skips');
    const out = run(teams({ pointKinds: [{ ...kinds[0], sources: [cut] }] }));
    expect(out.cards.calculator).toMatchObject({ kinds: [{ sources: [cut] }] });
  });
  it('drops a kind whose quote is not on its page, and names or ratings that do not read', () => {
    const out = run(
      teams({
        pointKinds: [{ ...kinds[0], sources: [at('A team scores 5 points for a card.')] }],
        teamNames: ['Same', 'Same'],
        bands: [
          { from: 0, name: 'Fair' },
          { from: 0, name: 'Again' },
        ],
      }),
    );
    expect(out.unsourced[0]).toMatchObject({ kind: 'calculator', text: 'Guessed' });
    expect(out.cards.calculator).toMatchObject({ names: null, bands: null, kinds: [{ id: 'points' }] });
  });
});

describe('the categories calculator', () => {
  const cats = (over: Record<string, unknown> = {}) => ({
    type: 'categories',
    categoryNames: [' Person ', 'Place', 'Thing'],
    minPlayers: 3,
    maxPlayers: 8,
    sources: [at(Q_CATS)],
    ...over,
  });
  it('keeps the names and the player counts', () => {
    expect(card(cats())).toEqual({
      type: 'categories',
      categories: ['Person', 'Place', 'Thing'],
      minPlayers: 3,
      maxPlayers: 8,
      sources: [at(Q_CATS)],
    });
  });
  it('drops it for too few or repeated categories or counts that do not fit', () => {
    for (const over of [
      { categoryNames: ['Person'] },
      { categoryNames: ['Person', 'Person'] },
      { minPlayers: null },
      { maxPlayers: 21 },
      { minPlayers: 5, maxPlayers: 3 },
      { minPlayers: 0 },
      { sources: [] },
    ]) {
      expect(run(cats(over)).missing).toEqual(['calculator']);
    }
  });
});

describe('the hands calculator', () => {
  const rule = (over: Record<string, unknown> = {}) => ({
    id: 'made',
    for: 'hand',
    whenJson: '[{"a":{"in":"tricks"},"cmp":">","b":6}]',
    giveJson: '[{"to":{"pick":"makers"},"points":{"op":"-","a":{"in":"tricks"},"b":6}}]',
    countersJson: '[]',
    sources: [at(Q_BID)],
    ...over,
  });
  const hands = (over: Record<string, unknown> = {}) => ({
    type: 'hands',
    handSides: [' North ', 'South'],
    handSeats: [],
    handInputs: [
      { id: 'makers', kind: 'pick', label: 'Who bid?', per: 'hand', min: 0, max: 1 },
      { id: 'tricks', kind: 'number', label: 'Tricks taken', per: 'hand', min: 0, max: 13 },
    ],
    handRules: [
      rule(),
      rule({
        id: 'failed',
        whenJson: '[{"a":{"in":"tricks"},"cmp":"<=","b":6}]',
        giveJson: '[{"to":{"otherThan":"makers"},"points":2}]',
        sources: [at(Q_FAIL)],
      }),
    ],
    handCounters: [],
    target: 6,
    sources: [at(Q_BID)],
    ...over,
  });
  it('keeps the sides, inputs and rules, each rule with its quote', () => {
    const out = card(hands());
    expect(out).toMatchObject({
      type: 'hands',
      sides: ['North', 'South'],
      seats: null,
      target: 6,
      direction: 'high',
      counters: [],
    });
    expect((out as { rules: { id: string; give: unknown[] }[] }).rules.map((r) => r.id)).toEqual(['made', 'failed']);
    expect(storedCard('calculator', out)).toEqual({ card: out });
  });
  it('keeps seats as two lists and the counters', () => {
    expect(
      card(
        hands({
          handSeats: [
            [1, 3],
            [2, 4],
          ],
          handCounters: [{ id: 'bags', label: ' Bags ', at: 10, points: -100 }],
        }),
      ),
    ).toMatchObject({
      seats: [
        [1, 3],
        [2, 4],
      ],
      counters: [{ id: 'bags', label: 'Bags', at: 10, points: -100 }],
    });
  });
  it('keeps a rule whose quote stops short of its full stop, as a calculator’s may', () => {
    const cut = at('The side that took the bid scores 1 point for each trick it takes above six');
    const out = run(hands({ handRules: [rule({ sources: [cut] })] }));
    expect(out.cards.calculator).toMatchObject({ rules: [{ sources: [cut] }] });
  });
  it('drops a rule that is not a list or whose quote is not on its page, and the card with no rule left', () => {
    const out = run(
      hands({
        handRules: [rule({ whenJson: '{"a":1}' }), rule({ id: 'two', sources: [at('The bid side scores a point.')] })],
      }),
    );
    expect(out.missing).toEqual(['calculator']);
    expect(out.unsourced.map((u) => u.text)).toEqual(['Hand rule made', 'Hand rule two', 'Score Calculator: hands']);
    expect(run(hands({ handRules: [rule({ giveJson: 'nope' })] })).missing).toEqual(['calculator']);
  });
  it('drops a rule whose id repeats, and an input that is out of order', () => {
    const repeat = run(hands({ handRules: [rule(), rule()] }));
    expect(repeat.cards.calculator).toMatchObject({ rules: [{ id: 'made' }] });
    expect(repeat.unsourced[0]?.reason).toBe('a rule has no id of its own');
    const inputs = run(
      hands({
        handInputs: [
          { id: 'tricks', kind: 'number', label: 'Tricks', per: 'hand', min: 5, max: 1 },
          { id: 'tricks', kind: 'number', label: 'Tricks', per: 'hand', min: 0, max: 13 },
          { id: ' ', kind: 'tick', label: 'Alone', per: 'hand', min: 0, max: 1 },
        ],
      }),
    );
    expect(inputs.cards.calculator).toMatchObject({ inputs: [{ id: 'tricks', max: 13 }] });
    expect(inputs.unsourced.map((u) => u.reason)).toEqual([
      'its largest is below its smallest',
      'an input has no id of its own',
    ]);
  });
  it('drops it for sides that are not two, who wins missing, or no source', () => {
    for (const over of [
      { handSides: ['North'] },
      { handSides: ['North', ' '] },
      { direction: null },
      { sources: [] },
    ]) {
      expect(run(hands(over)).missing).toEqual(['calculator']);
    }
  });
  it('is refused when stored if its rules are not the page’s shape', () => {
    const out = card(hands({ handRules: [rule({ giveJson: '[{"to":"nobody","points":1}]' })] }));
    const stored = storedCard('calculator', out);
    expect('problem' in stored && stored.problem).toContain('calculator');
  });
});

describe('the extras text of a calculator', () => {
  const read = (calculator: Record<string, unknown>) => {
    const parsed = parseCards(JSON.stringify({ calculator: { ...BASE, ...calculator } }), ['calculator']);
    if ('refused' in parsed) throw new Error(parsed.refused);
    return verifyCards(parsed, SRC, ['calculator']).cards.calculator;
  };
  it('adds what is in the text to the answer, a plain field winning when both name one', () => {
    expect(
      read({ extraJson: JSON.stringify({ targetByCount: [{ players: 3, target: 10 }], target: 99 }) }),
    ).toMatchObject({ target: 10, targetByCount: [{ players: 3, target: 10 }] });
  });
  it('adds nothing for text that is not a JSON object', () => {
    for (const extraJson of ['', 'not json', '[1]', 'null', '7']) {
      expect(read({ extraJson })).toMatchObject({ type: 'scoreboard', targetByCount: null });
    }
  });
  it('leaves a richer type without its extras unsourced', () => {
    const parsed = parseCards(JSON.stringify({ calculator: { ...BASE, type: 'categories', extraJson: 'oops' } }), [
      'calculator',
    ]);
    if ('refused' in parsed) throw new Error(parsed.refused);
    expect(verifyCards(parsed, SRC, ['calculator']).missing).toEqual(['calculator']);
  });
});

describe('asking for all four parts', () => {
  const ok = (body: unknown): DraftReply => ({ text: JSON.stringify(body), stop: 'end_turn', refusal: null });
  const CALC = { ...BASE, extraJson: '{}' };
  const HOWTO = {
    lines: [{ section: 'goal', text: 'Reach ten points.', counts: null, level: null, sources: [at(Q_TARGET)] }],
  };
  const PARTS = { setup: { counts: [2], lines: [] }, scoring: { rules: [] }, calculator: CALC, howto: HOWTO };
  const answer = (kinds: readonly DraftKind[]) => ok(Object.fromEntries(kinds.map((k) => [k, PARTS[k]])));

  it('asks for each part on its own, and keeps every answer', async () => {
    const ask = vi.fn(async (_src: WriteUpSource, kinds: readonly DraftKind[]) => answer(kinds));
    const out = await cardsFrom(ask, SRC, [...DRAFT_KINDS]);
    expect(ask.mock.calls.map((c) => c[1])).toEqual(DRAFT_KINDS.map((k) => [k]));
    expect(Object.keys(out.cards).sort()).toEqual(['calculator', 'howto']);
    expect(out.missing.sort()).toEqual(['scoring', 'setup']);
  });
  it('waits for the first part before asking the rest, so they read the rulebook from the cache', async () => {
    const order: string[] = [];
    const ask = async (_src: WriteUpSource, kinds: readonly DraftKind[]) => {
      order.push(`start ${kinds[0]}`);
      await Promise.resolve();
      order.push(`end ${kinds[0]}`);
      return answer(kinds);
    };
    await cardsFrom(ask, SRC, ['setup', 'scoring', 'howto']);
    expect(order.slice(0, 2)).toEqual(['start setup', 'end setup']);
    expect(order.slice(2, 4)).toEqual(['start scoring', 'start howto']);
  });
  it('stops after the first part when it is refused', async () => {
    const ask = vi.fn(async () => ({ text: '', stop: 'max_tokens', refusal: null }) as DraftReply);
    await expect(cardsFrom(ask, SRC, ['setup', 'scoring'])).rejects.toMatchObject({ code: 'DRAFT_UNUSABLE' });
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it('asks for only the parts named, each on its own', async () => {
    const ask = vi.fn(async (_src: WriteUpSource, kinds: readonly DraftKind[]) => answer(kinds));
    await cardsFrom(ask, SRC, ['scoring', 'calculator']);
    expect(ask.mock.calls.map((c) => c[1])).toEqual([['scoring'], ['calculator']]);
  });
  it('is refused when any request is', async () => {
    const ask = async (_src: WriteUpSource, kinds: readonly DraftKind[]) =>
      kinds.includes('calculator') ? ({ text: '', stop: 'max_tokens', refusal: null } as DraftReply) : answer(kinds);
    await expect(cardsFrom(ask, SRC, [...DRAFT_KINDS])).rejects.toMatchObject({ code: 'DRAFT_UNUSABLE' });
  });
});

describe('a quote that ends in a table of numbers', () => {
  it('is whole when a sentence leads into four figures or more', () => {
    expect(sentenceProblem('Multiple players can win the game. 2 6 3 5 4 4 5 3 6 3')).toBeNull();
    expect(sentenceProblem('The targets are 2 6 3 5')).toBeNull();
  });
  it('is cut off with fewer figures or words after a sentence', () => {
    const cut = 'its quote is cut off before the end of its sentence';
    expect(sentenceProblem('Multiple players can win the game. 2 6 3')).toBe(cut);
    expect(sentenceProblem('Multiple players can win the game 2 6 then more')).toBe(cut);
  });
});

describe('a field of the extras text that is null', () => {
  it('reads as left out', () => {
    const parsed = parseCards(
      JSON.stringify({
        calculator: {
          ...BASE,
          type: 'teams',
          target: 30,
          extraJson: JSON.stringify({ unit: null, turns: null, turnsLabel: null, teamNames: null }),
          sources: [at(Q_TURNS)],
        },
      }),
      ['calculator'],
    );
    if ('refused' in parsed) throw new Error(parsed.refused);
    expect(verifyCards(parsed, SRC, ['calculator']).cards.calculator).toMatchObject({
      unit: 'points',
      turns: 3,
      turnsLabel: 'Turns each',
      names: null,
    });
  });
});

// Each edge of the checks above, one at a time, so a check that stops working fails a test.

const reasons = (over: Record<string, unknown>) => run(over).unsourced.map((u) => u.reason);
const long = 'x'.repeat(41);

describe('the fields an answer leaves out', () => {
  it('read as empty', () => {
    const parsed = parseCards(JSON.stringify({ calculator: BASE }), ['calculator']);
    if ('refused' in parsed) throw new Error(parsed.refused);
    expect(parsed.calculator).toMatchObject({
      targetByCount: [],
      teamNames: [],
      pointKinds: [],
      bands: [],
      categoryNames: [],
      handSides: [],
      handSeats: [],
      handInputs: [],
      handRules: [],
      handCounters: [],
    });
  });
  it('are refused for an answer that is not an object', () => {
    for (const calculator of [null, 'text', 4]) {
      expect('refused' in parseCards(JSON.stringify({ calculator }), ['calculator'])).toBe(true);
    }
  });
  it('are not taken from an extras text that is not an object, or is not text', () => {
    for (const extraJson of ['null', '[1]', '5', 'nope', 7]) {
      const parsed = parseCards(
        JSON.stringify({ calculator: { ...BASE, type: 'teams', target: 30, extraJson, sources: [at(Q_TURNS)] } }),
        ['calculator'],
      );
      if ('refused' in parsed) throw new Error(parsed.refused);
      expect(verifyCards(parsed, SRC, ['calculator']).cards.calculator).toMatchObject({ names: null, turns: 3 });
    }
  });
});

describe('a scoreboard’s counts at their edges', () => {
  it('keeps the fewest and the most players, and a target of one or the greatest', () => {
    expect(
      card({
        target: 1,
        sources: [at(Q_TURNS)],
        targetByCount: [
          { players: 1, target: 1 },
          { players: 20, target: 100000 },
        ],
      }),
    ).toMatchObject({
      targetByCount: [
        { players: 1, target: 1 },
        { players: 20, target: 100000 },
      ],
    });
    expect(card({ targetByCount: [{ players: 3, target: 100001 }] })).toMatchObject({ targetByCount: null });
  });
});

describe('a score sheet’s rates', () => {
  const rated = (over: Record<string, unknown>) => ({
    label: ' Cards ',
    count: 2,
    points: 1,
    held: null,
    sources: [at(Q_TURNS)],
    ...over,
  });
  const sheet = (over: Record<string, unknown>) => run({ type: 'sheet', sources: [], categories: [rated(over)] });
  it('keeps a rate and trims its label', () => {
    expect(sheet({}).cards.calculator).toMatchObject({
      categories: [{ id: 'c1', label: 'Cards', rate: { count: 2, points: 1 }, held: null }],
    });
    expect(sheet({ points: -100000 }).cards.calculator).toMatchObject({ categories: [{ rate: { points: -100000 } }] });
  });
  it('drops a rate that counts nothing, has points out of range, or is half given', () => {
    expect(sheet({ count: 0 }).unsourced[0]?.reason).toBe('its rate counts fewer than one');
    expect(sheet({ count: 100001 }).unsourced[0]?.reason).toBe('its rate counts more than 100000');
    expect(sheet({ points: -100001 }).unsourced[0]?.reason).toBe('its rate has points out of range');
    expect(sheet({ points: 100001 }).unsourced[0]?.reason).toBe('its rate has points out of range');
    expect(sheet({ points: null }).unsourced[0]?.reason).toBe('its rate is half given');
    expect(sheet({ count: null }).unsourced[0]?.reason).toBe('its rate is half given');
  });
  it('drops a held box above the greatest', () => {
    expect(sheet({ count: null, points: null, held: 100001 }).unsourced[0]?.reason).toBe(
      'its held box is more than 100000',
    );
  });
});

describe('a team game’s names, label, ratings and kinds', () => {
  const kind = (over: Record<string, unknown> = {}) => ({
    label: ' Guessed ',
    note: ' 1 point each ',
    points: 1,
    to: 'self',
    sources: [at(Q_GUESS)],
    ...over,
  });
  const teams = (over: Record<string, unknown> = {}) => ({
    type: 'teams',
    target: 30,
    turnSeconds: 60,
    unit: 'cards',
    turns: 3,
    turnsLabel: 'Turns',
    teamNames: [],
    pointKinds: [kind()],
    bands: [],
    sources: [at(Q_TURNS)],
    ...over,
  });
  const got = (over: Record<string, unknown>) => card(teams(over)) as Record<string, unknown>;
  it('names the teams only for two names that read and differ', () => {
    expect(got({ teamNames: [' A ', ' B '] }).names).toEqual(['A', 'B']);
    for (const teamNames of [['A'], [' ', 'B'], ['A', ' '], [long, 'B'], ['A', long], ['A', 'A'], ['A', ' A ']]) {
      expect(got({ teamNames }).names).toBeNull();
    }
  });
  it('keeps the turns label that reads, trimmed, and the usual one otherwise', () => {
    expect(got({ turnsLabel: ' Rounds ' }).turnsLabel).toBe('Rounds');
    expect(got({ turnsLabel: ' ' }).turnsLabel).toBe('Turns each');
    expect(got({ turnsLabel: long }).turnsLabel).toBe('Turns each');
  });
  it('keeps the turns from one up to the greatest, and three otherwise', () => {
    expect(got({ turns: 1 }).turns).toBe(1);
    expect(got({ turns: 100000 }).turns).toBe(100000);
    for (const turns of [0, 100001, null]) expect(got({ turns }).turns).toBe(3);
  });
  it('keeps the ratings that read, trimmed, and drops the others', () => {
    expect(
      got({
        bands: [
          { from: 0, name: ' Fair ' },
          { from: -1, name: 'Below' },
          { from: 5, name: ' ' },
          { from: 6, name: long },
          { from: 100001, name: 'Over' },
          { from: 100000, name: 'Top' },
        ],
      }).bands,
    ).toEqual([
      { from: 0, name: 'Fair' },
      { from: 100000, name: 'Top' },
    ]);
  });
  it('keeps a kind trimmed, and drops each that does not read, one problem at a time', () => {
    expect(got({}).kinds).toEqual([
      { id: 'k1', label: 'Guessed', note: '1 point each', points: 1, to: 'self', sources: [at(Q_GUESS)] },
    ]);
    const why = (over: Record<string, unknown>) => run(teams({ pointKinds: [kind(over)] })).unsourced[0]?.reason;
    expect(why({ label: ' ' })).toBe('the kind is blank');
    expect(why({ label: long })).toBe(`the kind is longer than 40 characters`);
    expect(why({ note: ' ' })).toBe('its note is blank');
    expect(why({ note: 'x'.repeat(121) })).toBe('its note is longer than 120 characters');
    expect(why({ points: 0 })).toBe('it is worth less than one point');
    expect(why({ points: 100001 })).toBe('it is worth more than 100000');
    expect(why({ sources: [at('A team scores 5 points for a card.')] })).toContain('its quote is not on page');
  });
});

describe('the categories calculator at its edges', () => {
  const cats = (over: Record<string, unknown> = {}) => ({
    type: 'categories',
    categoryNames: ['Person', 'Place'],
    minPlayers: 1,
    maxPlayers: 20,
    sources: [at(Q_CATS)],
    ...over,
  });
  it('keeps two categories, and player counts from one to twenty or all the same', () => {
    expect(card(cats())).toMatchObject({ categories: ['Person', 'Place'], minPlayers: 1, maxPlayers: 20 });
    expect(card(cats({ minPlayers: 4, maxPlayers: 4 }))).toMatchObject({ minPlayers: 4, maxPlayers: 4 });
  });
  it('says why it is dropped', () => {
    const why = (over: Record<string, unknown>) => reasons(cats(over))[0];
    expect(why({ categoryNames: [' ', 'Place'] })).toBe('a category is blank');
    expect(why({ categoryNames: ['Person', long] })).toBe('a category is longer than 40 characters');
    expect(why({ categoryNames: ['Person'] })).toBe('it has fewer than two categories');
    expect(why({ categoryNames: ['Person', ' Person '] })).toBe('two categories have the same name');
    expect(why({ minPlayers: null })).toBe('it does not say how many players');
    expect(why({ maxPlayers: null })).toBe('it does not say how many players');
    for (const over of [{ minPlayers: 0 }, { maxPlayers: 21 }, { minPlayers: 5, maxPlayers: 4 }]) {
      expect(why(over)).toBe('its player counts are out of range');
    }
  });
});

describe('the hands calculator at its edges', () => {
  const input = (over: Record<string, unknown> = {}) => ({
    id: ' tricks ',
    kind: 'number',
    label: ' Tricks taken ',
    per: 'hand',
    min: 0,
    max: 13,
    ...over,
  });
  const rule = (over: Record<string, unknown> = {}) => ({
    id: ' made ',
    for: 'hand',
    whenJson: '[]',
    giveJson: '[]',
    countersJson: '[]',
    sources: [at(Q_BID)],
    ...over,
  });
  const hands = (over: Record<string, unknown> = {}) => ({
    type: 'hands',
    handSides: ['North', 'South'],
    handSeats: [],
    handInputs: [input()],
    handRules: [rule()],
    handCounters: [],
    target: 6,
    sources: [at(Q_BID)],
    ...over,
  });
  const body = (over: Record<string, unknown> = {}) =>
    card(hands(over)) as unknown as { inputs: { id: string; label: string }[]; rules: { id: string }[] };
  it('trims an input and a rule, and keeps an input from its least to its greatest', () => {
    const out = body({
      handInputs: [input(), input({ id: 'one', min: 1, max: 1 }), input({ id: 'top', min: 0, max: 100000 })],
    });
    expect(out.inputs.map((i) => [i.id, i.label])).toEqual([
      ['tricks', 'Tricks taken'],
      ['one', 'Tricks taken'],
      ['top', 'Tricks taken'],
    ]);
    expect(out.rules.map((r) => r.id)).toEqual(['made']);
  });
  it('drops an input one problem at a time, with the others kept', () => {
    const out = (extra: Record<string, unknown>) => run(hands({ handInputs: [input(), input({ id: 'b', ...extra })] }));
    const smallest = 'its largest is below its smallest';
    for (const [over, why] of [
      [{ label: ' ' }, 'an input is blank'],
      [{ id: ' ' }, 'an input has no id of its own'],
      [{ id: 'tricks' }, 'an input has no id of its own'],
      [{ id: ' tricks ' }, 'an input has no id of its own'],
      [{ min: -1, max: 5 }, smallest],
      [{ min: 0, max: 100001 }, smallest],
      [{ min: 3, max: 2 }, smallest],
    ] as const) {
      const run1 = out(over);
      expect(run1.unsourced.map((u) => u.reason)).toEqual([why]);
      expect((run1.cards.calculator as unknown as { inputs: unknown[] }).inputs).toHaveLength(1);
    }
  });
  it('drops a side that is blank or too long, with the other fine', () => {
    for (const handSides of [['North'], [' ', 'South'], ['North', ' '], []]) {
      expect(reasons(hands({ handSides }))[0]).toBe('it does not name its two sides');
    }
    expect(reasons(hands({ handSides: [long, 'South'] }))[0]).toBe('a side is longer than 40 characters');
    expect(reasons(hands({ handSides: ['North', long] }))[0]).toBe('a side is longer than 40 characters');
  });
  it('drops a rule one problem at a time, with a good one kept', () => {
    const good = rule({ id: 'ok' });
    const notList = 'its conditions, points or counters are not a list';
    for (const [over, why] of [
      [{ whenJson: '{}' }, notList],
      [{ giveJson: 'x' }, notList],
      [{ countersJson: '5' }, notList],
      [{ id: ' ' }, 'a rule has no id of its own'],
      [{ id: 'ok' }, 'a rule has no id of its own'],
      [{ id: ' ok ' }, 'a rule has no id of its own'],
      [{ sources: [at('A line that is not there.')] }, 'its quote is not on page 1 of rulebook 1'],
    ] as const) {
      const out = run(hands({ handRules: [good, rule({ id: 'b', ...over })] }));
      expect(out.unsourced.map((u) => u.reason)).toEqual([why]);
      expect((out.cards.calculator as unknown as { rules: unknown[] }).rules).toHaveLength(1);
    }
  });
});

describe('a quote that ends in a table, at its edges', () => {
  it('reads a table of exactly four figures however it is spaced or numbered', () => {
    expect(sentenceProblem('2 6 3 5')).toBeNull();
    expect(sentenceProblem('The targets are 12 6 3 5')).toBeNull();
    expect(sentenceProblem('The targets are 2 66 3 5')).toBeNull();
    expect(sentenceProblem('The targets are 2  6 3 5')).toBeNull();
    expect(sentenceProblem('The targets are 2 6 3 55')).toBeNull();
  });
  it('is cut off when words follow the figures or the figures are fewer', () => {
    const cut = 'its quote is cut off before the end of its sentence';
    expect(sentenceProblem('The targets are 2 6 3 5 and more')).toBe(cut);
    expect(sentenceProblem('The targets are 2 6 35')).toBe(cut);
  });
});
