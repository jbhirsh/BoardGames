// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { storedCard } from '../../api/_lib/storedCard';
import { readCard } from '../data/gameCards';

// storedCard.ts's new checks: each rule's kept value and nearest refusal.

const AT = { sources: [{ book: 1, page: 3, quote: 'q' }] };
const NONE = { sources: [] };
const MAX = 100000;
const calc = (body: unknown) => storedCard('calculator', body);
const kept = (body: object) => {
  expect(calc(body)).toEqual({ card: body });
  // The page's reader takes what the save keeps.
  expect(readCard('calculator', JSON.stringify(body))).not.toBeNull();
};
const refused = (body: unknown, at?: string, message?: string) => {
  const r = calc(body);
  expect(r, JSON.stringify(body).slice(0, 200)).toHaveProperty('problem');
  const problem = (r as { problem: string }).problem;
  if (at !== undefined) {
    const head = `the card is not a calculator card (${at}`;
    expect(problem.startsWith(head) && (problem[head.length] === ':' || problem[head.length] === '.'), problem).toBe(
      true,
    );
  }
  if (message !== undefined) expect(problem.endsWith(`: ${message})`), problem).toBe(true);
};
const flaw = (body: unknown, problem: string) => expect(calc(body)).toEqual({ problem });
const without = <T extends object>(o: T, key: string): object =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
const many = (n: number, one: unknown) => Array.from({ length: n }, () => one);
const text = (n: number) => 'x'.repeat(n);

// ---------------------------------------------------------------- scoreboard

const BOARD = {
  type: 'scoreboard',
  target: 100,
  rounds: null,
  direction: 'low',
  targetByCount: null,
  start: 0,
  negatives: true,
  tokens: null,
  ...AT,
};

describe('a scoreboard card', () => {
  it('keeps targetByCount as a list of player counts and targets, or null', () => {
    kept({ ...BOARD, targetByCount: [] });
    kept({ ...BOARD, targetByCount: [{ players: 2, target: 5 }] });
    kept({ ...BOARD, targetByCount: [{ players: 1, target: 1 }] });
    kept({ ...BOARD, targetByCount: [{ players: MAX, target: MAX }] });
    kept({ ...BOARD, targetByCount: many(30, { players: 2, target: 5 }) });
    refused({ ...BOARD, targetByCount: many(31, { players: 2, target: 5 }) }, 'targetByCount');
    refused({ ...BOARD, targetByCount: [{ players: 0, target: 5 }] }, 'targetByCount.0.players');
    refused({ ...BOARD, targetByCount: [{ players: 2, target: 0 }] }, 'targetByCount.0.target');
    refused({ ...BOARD, targetByCount: [{ players: MAX + 1, target: 5 }] }, 'targetByCount.0.players');
    refused({ ...BOARD, targetByCount: [{ players: 2, target: MAX + 1 }] }, 'targetByCount.0.target');
    refused({ ...BOARD, targetByCount: [{ players: 2.5, target: 5 }] }, 'targetByCount.0.players');
    refused({ ...BOARD, targetByCount: [{ players: 2, target: 5.5 }] }, 'targetByCount.0.target');
    refused({ ...BOARD, targetByCount: [{ players: '2', target: 5 }] }, 'targetByCount.0.players');
    refused({ ...BOARD, targetByCount: [{ players: 2 }] }, 'targetByCount.0.target');
    refused({ ...BOARD, targetByCount: [{ target: 5 }] }, 'targetByCount.0.players');
    refused({ ...BOARD, targetByCount: { players: 2, target: 5 } }, 'targetByCount');
    refused(without(BOARD, 'targetByCount'), 'targetByCount');
  });

  it('keeps only the two fields of a targetByCount entry', () => {
    expect(calc({ ...BOARD, targetByCount: [{ players: 2, target: 5, extra: 1 }] })).toEqual({
      card: { ...BOARD, targetByCount: [{ players: 2, target: 5 }] },
    });
  });

  it('keeps tokens as heart or null, and nothing else', () => {
    kept({ ...BOARD, tokens: 'heart' });
    refused({ ...BOARD, tokens: 'star' }, 'tokens');
    refused({ ...BOARD, tokens: '' }, 'tokens');
    refused({ ...BOARD, tokens: true }, 'tokens');
    refused(without(BOARD, 'tokens'), 'tokens');
  });
});

// --------------------------------------------------------------------- sheet

const SHEET = {
  type: 'sheet',
  direction: 'high',
  categories: [{ id: 'c', label: 'Birds', rate: null, held: null, ...AT }],
};
const box = (extra: object) => ({ ...SHEET, categories: [{ ...SHEET.categories[0], ...extra }] });

describe('a score sheet card, with a box held', () => {
  it('keeps a box that is held by one player for a number of points', () => {
    kept(box({ held: 1 }));
    kept(box({ held: 7 }));
    kept(box({ held: MAX }));
    kept(box({ rate: { count: 2, points: 3 }, held: null }));
    refused(box({ held: 0 }), 'categories.0.held');
    refused(box({ held: -1 }), 'categories.0.held');
    refused(box({ held: MAX + 1 }), 'categories.0.held');
    refused(box({ held: 1.5 }), 'categories.0.held');
    refused(box({ held: '3' }), 'categories.0.held');
    refused({ ...SHEET, categories: [without(SHEET.categories[0], 'held')] }, 'categories.0.held');
  });

  it('refuses a box that is a rate and held both', () => {
    refused(box({ rate: { count: 2, points: 3 }, held: 1 }), 'categories.0.held', 'a box is a rate or held, not both');
    flaw(
      box({ rate: { count: 2, points: 3 }, held: 1 }),
      'the card is not a calculator card (categories.0.held: a box is a rate or held, not both)',
    );
  });

  it('refuses a half-given rate when the box is held', () => {
    refused(box({ rate: { count: 2 }, held: null }), 'categories.0.rate.points');
  });

  it('keeps 60 boxes and refuses 61', () => {
    kept({ ...SHEET, categories: many(60, SHEET.categories[0]) });
    refused({ ...SHEET, categories: many(61, SHEET.categories[0]) }, 'categories');
  });
});

// --------------------------------------------------------------------- teams

const KIND = { id: 'k', label: 'Points', note: '1 each', points: 1, to: 'self', ...NONE };
const TEAMS = {
  type: 'teams',
  unit: 'points',
  turns: 3,
  turnsLabel: 'Turns each',
  kinds: [KIND],
  names: null,
  bands: null,
  twoPlayer: null,
  target: 30,
  turnSeconds: 60,
  ...AT,
};
const teams = (extra: object) => ({ ...TEAMS, ...extra });

describe('a teams card', () => {
  it('keeps a unit of points or cards', () => {
    kept(teams({ unit: 'cards' }));
    kept(TEAMS);
    refused(teams({ unit: 'tricks' }), 'unit');
    refused(teams({ unit: 1 }), 'unit');
    refused(without(TEAMS, 'unit'), 'unit');
  });

  it('keeps turns from 1 to the greatest a card holds', () => {
    kept(teams({ turns: 1 }));
    kept(teams({ turns: MAX }));
    refused(teams({ turns: 0 }), 'turns');
    refused(teams({ turns: MAX + 1 }), 'turns');
    refused(teams({ turns: 2.5 }), 'turns');
    refused(teams({ turns: '3' }), 'turns');
    refused(without(TEAMS, 'turns'), 'turns');
  });

  it('keeps a turns label of 1 to 40 characters', () => {
    kept(teams({ turnsLabel: 'x' }));
    kept(teams({ turnsLabel: text(40) }));
    refused(teams({ turnsLabel: '' }), 'turnsLabel');
    refused(teams({ turnsLabel: text(41) }), 'turnsLabel');
    refused(teams({ turnsLabel: 4 }), 'turnsLabel');
    refused(without(TEAMS, 'turnsLabel'), 'turnsLabel');
  });

  it('keeps 1 to 12 kinds of point, and refuses none or 13', () => {
    kept(teams({ kinds: many(12, KIND) }));
    refused(teams({ kinds: [] }), 'kinds');
    refused(teams({ kinds: many(13, KIND) }), 'kinds');
    refused(teams({ kinds: KIND }), 'kinds');
    refused(without(TEAMS, 'kinds'), 'kinds');
  });

  it('holds a kind of point to its fields', () => {
    kept(teams({ kinds: [{ ...KIND, to: 'other' }] }));
    kept(teams({ kinds: [{ ...KIND, to: 'minus' }] }));
    kept(teams({ kinds: [{ ...KIND, label: text(80), note: text(120) }] }));
    kept(teams({ kinds: [{ ...KIND, points: MAX }] }));
    // A label that says it all needs no note, for teams and for two players.
    kept(teams({ kinds: [{ ...KIND, note: '' }] }));
    kept(teams({ kinds: [{ ...KIND, ...AT }] }));
    refused(teams({ kinds: [{ ...KIND, to: 'both' }] }), 'kinds.0.to');
    refused(teams({ kinds: [{ ...KIND, label: text(81) }] }), 'kinds.0.label');
    refused(teams({ kinds: [{ ...KIND, label: '' }] }), 'kinds.0.label');
    refused(teams({ kinds: [{ ...KIND, note: text(121) }] }), 'kinds.0.note');
    refused(teams({ kinds: [{ ...KIND, id: '' }] }), 'kinds.0.id');
    refused(teams({ kinds: [{ ...KIND, id: text(61) }] }), 'kinds.0.id');
    kept(teams({ kinds: [{ ...KIND, id: text(60) }] }));
    refused(teams({ kinds: [{ ...KIND, points: 0 }] }), 'kinds.0.points');
    refused(teams({ kinds: [{ ...KIND, points: MAX + 1 }] }), 'kinds.0.points');
    refused(teams({ kinds: [{ ...KIND, points: 1.5 }] }), 'kinds.0.points');
    for (const key of ['id', 'label', 'note', 'points', 'to', 'sources'])
      refused(teams({ kinds: [without(KIND, key)] }), `kinds.0.${key}`);
  });

  it('refuses a kind whose source is not whole, and says which part', () => {
    refused(teams({ kinds: [{ ...KIND, sources: [{ book: 1, page: 3 }] }] }), 'kinds.0.sources.0.quote');
    refused(teams({ kinds: [{ ...KIND, sources: [{ book: 1, quote: 'x' }] }] }), 'kinds.0.sources.0.page');
    refused(teams({ kinds: [{ ...KIND, sources: [{ page: 2, quote: 'x' }] }] }), 'kinds.0.sources.0.book');
    refused(
      teams({ kinds: [{ ...KIND, sources: [...AT.sources, { book: 1, page: 0, quote: 'x' }] }] }),
      'kinds.0.sources.1.page',
    );
  });

  it('refuses a calculator with no source, and keeps one with two', () => {
    refused(teams({ sources: [] }), 'sources');
    kept(teams({ sources: [AT.sources[0], { book: 1, page: 4, quote: 'r' }] }));
  });

  it('keeps two team names, or null', () => {
    kept(teams({ names: ['Reds', 'Blues'] }));
    kept(teams({ names: [text(40), 'x'] }));
    kept(teams({ names: ['x', text(40)] }));
    refused(teams({ names: ['Reds'] }), 'names');
    refused(teams({ names: ['Reds', 'Blues', 'Greens'] }), 'names');
    refused(teams({ names: ['', 'Blues'] }), 'names.0');
    refused(teams({ names: ['Reds', ''] }), 'names.1');
    refused(teams({ names: [text(41), 'Blues'] }), 'names.0');
    refused(teams({ names: ['Reds', text(41)] }), 'names.1');
    refused(teams({ names: 'Reds' }), 'names');
    refused(without(TEAMS, 'names'), 'names');
  });

  it('keeps up to 12 bands, each a start and a name, or null', () => {
    const band = { from: 0, name: 'Novice' };
    kept(teams({ bands: [] }));
    kept(teams({ bands: [band] }));
    kept(teams({ bands: [{ from: MAX, name: text(80) }] }));
    kept(teams({ bands: many(12, band) }));
    refused(teams({ bands: many(13, band) }), 'bands');
    refused(teams({ bands: [{ from: -1, name: 'x' }] }), 'bands.0.from');
    refused(teams({ bands: [{ from: MAX + 1, name: 'x' }] }), 'bands.0.from');
    refused(teams({ bands: [{ from: 1.5, name: 'x' }] }), 'bands.0.from');
    refused(teams({ bands: [{ from: 0, name: '' }] }), 'bands.0.name');
    refused(teams({ bands: [{ from: 0, name: text(81) }] }), 'bands.0.name');
    refused(teams({ bands: [{ name: 'x' }] }), 'bands.0.from');
    refused(teams({ bands: [{ from: 0 }] }), 'bands.0.name');
    refused(teams({ bands: band }), 'bands');
    refused(without(TEAMS, 'bands'), 'bands');
  });

  it('keeps a two-player variant with its own kinds, label and bands', () => {
    const two = { kinds: [KIND], turnsLabel: 'Turns', bands: null };
    kept(teams({ twoPlayer: two }));
    kept(teams({ twoPlayer: { ...two, bands: [{ from: 3, name: 'Fine' }] } }));
    kept(teams({ twoPlayer: { ...two, kinds: many(12, KIND) } }));
    kept(teams({ twoPlayer: { ...two, bands: many(12, { from: 0, name: 'x' }) } }));
    kept(teams({ twoPlayer: { ...two, turnsLabel: text(40) } }));
    kept(teams({ twoPlayer: { ...two, kinds: [{ ...KIND, note: '' }] } }));
    refused(teams({ twoPlayer: { ...two, kinds: [] } }), 'twoPlayer.kinds');
    refused(teams({ twoPlayer: { ...two, kinds: many(13, KIND) } }), 'twoPlayer.kinds');
    refused(teams({ twoPlayer: { ...two, kinds: [{ ...KIND, to: 'x' }] } }), 'twoPlayer.kinds.0.to');
    refused(
      teams({ twoPlayer: { ...two, kinds: [{ ...KIND, sources: [{ book: 1, page: 3 }] }] } }),
      'twoPlayer.kinds.0.sources.0.quote',
    );
    refused(teams({ twoPlayer: { ...two, turnsLabel: '' } }), 'twoPlayer.turnsLabel');
    refused(teams({ twoPlayer: { ...two, turnsLabel: text(41) } }), 'twoPlayer.turnsLabel');
    refused(teams({ twoPlayer: { ...two, bands: many(13, { from: 0, name: 'x' }) } }), 'twoPlayer.bands');
    refused(teams({ twoPlayer: { ...two, bands: [{ from: -1, name: 'x' }] } }), 'twoPlayer.bands.0.from');
    refused(teams({ twoPlayer: without(two, 'kinds') }), 'twoPlayer.kinds');
    refused(teams({ twoPlayer: without(two, 'turnsLabel') }), 'twoPlayer.turnsLabel');
    refused(teams({ twoPlayer: without(two, 'bands') }), 'twoPlayer.bands');
    refused(teams({ twoPlayer: [] }), 'twoPlayer');
    refused(without(TEAMS, 'twoPlayer'), 'twoPlayer');
  });

  it('keeps only the fields of the variant', () => {
    const two = { kinds: [KIND], turnsLabel: 'Turns', bands: null };
    expect(calc(teams({ twoPlayer: { ...two, extra: 1 } }))).toEqual({ card: teams({ twoPlayer: two }) });
  });

  it('checks every line of its words is plain text, naming it', () => {
    const bad = '<b>x</b>';
    const two = { kinds: [KIND], turnsLabel: 'Turns', bands: null };
    flaw(teams({ turnsLabel: bad }), 'the turns label holds markup');
    flaw(teams({ kinds: [{ ...KIND, label: bad }] }), 'a kind of point holds markup');
    flaw(teams({ kinds: [{ ...KIND, note: bad }] }), 'its note holds markup');
    flaw(teams({ names: [bad, 'Blues'] }), 'a team name holds markup');
    flaw(teams({ names: ['Reds', bad] }), 'a team name holds markup');
    flaw(teams({ bands: [{ from: 0, name: bad }] }), 'a rating holds markup');
    flaw(teams({ twoPlayer: { ...two, turnsLabel: bad } }), 'the two-player turns label holds markup');
    flaw(teams({ twoPlayer: { ...two, kinds: [{ ...KIND, label: bad }] } }), 'a kind of point holds markup');
    flaw(teams({ twoPlayer: { ...two, kinds: [{ ...KIND, note: bad }] } }), 'its note holds markup');
    flaw(teams({ twoPlayer: { ...two, bands: [{ from: 0, name: bad }] } }), 'a rating holds markup');
    // a second kind, name and band are checked too, not only the first
    flaw(teams({ kinds: [KIND, { ...KIND, label: bad }] }), 'a kind of point holds markup');
    flaw(teams({ kinds: [KIND, { ...KIND, note: bad }] }), 'its note holds markup');
    flaw(
      teams({
        bands: [
          { from: 0, name: 'ok' },
          { from: 1, name: bad },
        ],
      }),
      'a rating holds markup',
    );
    flaw(teams({ twoPlayer: { ...two, kinds: [KIND, { ...KIND, label: bad }] } }), 'a kind of point holds markup');
    flaw(
      teams({
        twoPlayer: {
          ...two,
          bands: [
            { from: 0, name: 'ok' },
            { from: 1, name: bad },
          ],
        },
      }),
      'a rating holds markup',
    );
    // and what the words are: a link, not only markup
    flaw(teams({ kinds: [{ ...KIND, label: 'x.com' }] }), 'a kind of point holds a link, an address or an @name');
    // all of it plain keeps
    kept(teams({ names: ['Reds', 'Blues'], bands: [{ from: 0, name: 'Fine' }], twoPlayer: two }));
  });

  it('keeps the old fields as before', () => {
    kept(teams({ target: null, turnSeconds: null }));
    refused(teams({ turnSeconds: 0 }), 'turnSeconds');
    refused(teams({ target: '30' }), 'target');
  });
});

// ---------------------------------------------------------------- categories

const CATS = { type: 'categories', categories: ['Red', 'Blue'], minPlayers: 2, maxPlayers: 4, ...AT };
const cats = (extra: object) => ({ ...CATS, ...extra });

describe('a categories card', () => {
  it('keeps 2 to 8 categories of 1 to 40 characters', () => {
    kept(CATS);
    kept(cats({ categories: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] }));
    kept(cats({ categories: [text(40), 'b'] }));
    refused(cats({ categories: ['a'] }), 'categories');
    refused(cats({ categories: [] }), 'categories');
    refused(cats({ categories: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }), 'categories');
    refused(cats({ categories: ['a', ''] }), 'categories.1');
    refused(cats({ categories: ['a', text(41)] }), 'categories.1');
    refused(cats({ categories: ['a', 2] }), 'categories.1');
    refused(cats({ categories: 'ab' }), 'categories');
    refused(without(CATS, 'categories'), 'categories');
  });

  it('keeps the players from 1 to 30, the most at least the fewest', () => {
    kept(cats({ minPlayers: 1, maxPlayers: 1 }));
    kept(cats({ minPlayers: 30, maxPlayers: 30 }));
    kept(cats({ minPlayers: 3, maxPlayers: 3 }));
    refused(cats({ minPlayers: 0 }), 'minPlayers');
    refused(cats({ maxPlayers: 31 }), 'maxPlayers');
    refused(cats({ maxPlayers: 0, minPlayers: 1 }), 'maxPlayers');
    refused(cats({ minPlayers: 1.5 }), 'minPlayers');
    refused(cats({ maxPlayers: '4' }), 'maxPlayers');
    refused(without(CATS, 'minPlayers'), 'minPlayers');
    refused(without(CATS, 'maxPlayers'), 'maxPlayers');
    flaw(
      cats({ minPlayers: 4, maxPlayers: 3 }),
      'the card is not a calculator card (its body: at most as few as at least)',
    );
  });

  it('needs its source, and keeps only its own fields', () => {
    refused(without(CATS, 'sources'), 'sources');
    refused(cats({ sources: [] }), 'sources');
    refused(cats({ sources: [{ ...AT.sources[0], page: 0 }] }), 'sources.0.page');
    expect(calc(cats({ extra: 1 }))).toEqual({ card: CATS });
  });

  it('checks every category is plain text, naming it', () => {
    flaw(cats({ categories: ['<b>x</b>', 'b'] }), 'a category holds markup');
    flaw(cats({ categories: ['a', '<b>x</b>'] }), 'a category holds markup');
    flaw(cats({ categories: ['a', 'x.com'] }), 'a category holds a link, an address or an @name');
  });
});

// --------------------------------------------------------------------- hands

const INPUT = { id: 'tricks', kind: 'number', label: 'Tricks', per: 'hand', min: 0, max: 5 };
const RULE = {
  id: 'made',
  for: 'hand',
  when: [],
  give: [],
  counters: [],
  ...NONE,
};
const HANDS = {
  type: 'hands',
  sides: ['Us', 'Them'],
  seats: null,
  inputs: [INPUT],
  rules: [RULE],
  counters: [],
  target: 10,
  rounds: null,
  direction: 'high',
  ...AT,
};
const hands = (extra: object) => ({ ...HANDS, ...extra });
const rule = (extra: object) => hands({ rules: [{ ...RULE, ...extra }] });
const input = (extra: object) => hands({ inputs: [{ ...INPUT, ...extra }] });
const COND = { a: { in: 'tricks' }, cmp: '<', b: 3 };

describe('a hands card', () => {
  it('keeps a hands card, with its seats, counters and target given, as it is', () => {
    kept(HANDS);
    kept(
      hands({
        seats: [
          [1, 3],
          [2, 4],
        ],
        counters: [{ id: 'bags', label: 'Bags', at: 10, points: -100 }],
        target: null,
        rounds: 5,
        direction: 'low',
      }),
    );
  });

  it('seats exactly four players, two on each side, each once', () => {
    for (const seats of [
      [[1], [2]],
      [[1, 2, 3], [4]],
      [
        [1, 3],
        [2, 5],
      ],
      [
        [1, 3],
        [3, 4],
      ],
      [
        [1, 2],
        [2, 3],
      ],
      [[], [1, 2, 3, 4]],
      [
        [1, 3],
        [2, 4, 5],
      ],
    ]) {
      refused(hands({ seats }), 'seats');
      expect(readCard('calculator', JSON.stringify(hands({ seats })))).toBeNull();
    }
    for (const seats of [
      [
        [1, 3],
        [2, 4],
      ],
      [
        [4, 1],
        [3, 2],
      ],
    ]) {
      kept(hands({ seats }));
      expect(readCard('calculator', JSON.stringify(hands({ seats })))).not.toBeNull();
    }
  });

  it('refuses a card with a field missing or of the wrong type', () => {
    for (const key of Object.keys(HANDS).filter((k) => k !== 'type')) refused(without(HANDS, key), key);
    refused(hands({ sides: 'ab' }), 'sides');
    refused(hands({ inputs: {} }), 'inputs');
    refused(hands({ rules: {} }), 'rules');
    refused(hands({ counters: {} }), 'counters');
    refused(hands({ target: '10' }), 'target');
    refused(hands({ rounds: 0 }), 'rounds');
    refused(hands({ rounds: '3' }), 'rounds');
    refused(hands({ direction: 'up' }), 'direction');
    refused(hands({ sources: [{ ...AT.sources[0], quote: '' }] }), 'sources.0.quote');
  });

  it('keeps two sides of 1 to 40 characters', () => {
    kept(hands({ sides: [text(40), 'x'] }));
    kept(hands({ sides: ['x', text(40)] }));
    refused(hands({ sides: ['Us'] }), 'sides');
    refused(hands({ sides: ['Us', 'Them', 'It'] }), 'sides');
    refused(hands({ sides: ['', 'Them'] }), 'sides.0');
    refused(hands({ sides: ['Us', ''] }), 'sides.1');
    refused(hands({ sides: [text(41), 'Them'] }), 'sides.0');
    refused(hands({ sides: ['Us', text(41)] }), 'sides.1');
  });

  it('keeps seats given as null or as numbers 1 to 4, and refuses what is not a number there', () => {
    kept(hands({ seats: null }));
    refused(
      hands({
        seats: [
          [0, 2],
          [1, 3],
        ],
      }),
      'seats.0.0',
    );
    refused(
      hands({
        seats: [
          [1, 3],
          [2, 0],
        ],
      }),
      'seats.1.1',
    );
    refused(
      hands({
        seats: [
          [1.5, 3],
          [2, 4],
        ],
      }),
      'seats.0.0',
    );
    refused(
      hands({
        seats: [
          [1, 3],
          [2, 21],
        ],
      }),
      'seats',
    );
    refused(hands({ seats: [[1, 2], 3] }), 'seats.1');
    refused(hands({ seats: [1, 2] }), 'seats.0');
    refused(hands({ seats: [many(31, 1), [2]] }), 'seats.0');
  });

  it('keeps up to 8 inputs, and refuses 9', () => {
    kept(hands({ inputs: [] }));
    kept(hands({ inputs: many(8, INPUT) }));
    refused(hands({ inputs: many(9, INPUT) }), 'inputs');
  });

  it('holds an input to its kind, per, label and range', () => {
    for (const kind of ['pick', 'number', 'tick']) kept(input({ kind }));
    for (const per of ['hand', 'seat']) kept(input({ per }));
    kept(input({ label: text(80), id: text(60) }));
    kept(input({ min: 0, max: 0 }));
    kept(input({ min: MAX, max: MAX }));
    kept(input({ min: 3, max: 3 }));
    refused(input({ kind: 'text' }), 'inputs.0.kind');
    refused(input({ per: 'side' }), 'inputs.0.per');
    refused(input({ label: '' }), 'inputs.0.label');
    refused(input({ label: text(81) }), 'inputs.0.label');
    refused(input({ id: '' }), 'inputs.0.id');
    refused(input({ id: text(61) }), 'inputs.0.id');
    refused(input({ min: -1 }), 'inputs.0.min');
    refused(input({ max: -1, min: -1 }), 'inputs.0.min');
    refused(input({ max: MAX + 1 }), 'inputs.0.max');
    refused(input({ min: 1.5 }), 'inputs.0.min');
    refused(input({ max: '5' }), 'inputs.0.max');
    for (const key of Object.keys(INPUT)) refused(hands({ inputs: [without(INPUT, key)] }), `inputs.0.${key}`);
  });

  it('refuses an input whose largest is below its smallest, and says so', () => {
    const message = 'the card is not a calculator card (inputs.0.max: its largest is below its smallest)';
    flaw(input({ min: 3, max: 2 }), message);
    flaw(input({ min: 1, max: 0 }), message);
    flaw(input({ min: MAX, max: MAX - 1 }), message);
    kept(input({ min: 2, max: 3 }));
    kept(input({ min: 0, max: 1 }));
  });

  it('keeps 1 to 20 rules', () => {
    kept(hands({ rules: many(20, RULE) }));
    refused(hands({ rules: [] }), 'rules');
    refused(hands({ rules: many(21, RULE) }), 'rules');
  });

  it('holds a rule to its fields and the three places it is for', () => {
    for (const f of ['hand', 'seat', 'side']) kept(rule({ for: f }));
    kept(rule({ id: text(60) }));
    kept(rule({ ...AT }));
    refused(rule({ for: 'table' }), 'rules.0.for');
    refused(rule({ id: '' }), 'rules.0.id');
    refused(rule({ id: text(61) }), 'rules.0.id');
    for (const key of Object.keys(RULE)) refused(hands({ rules: [without(RULE, key)] }), `rules.0.${key}`);
    refused(rule({ when: COND }), 'rules.0.when');
    refused(rule({ give: {} }), 'rules.0.give');
    refused(rule({ counters: {} }), 'rules.0.counters');
  });

  it('refuses a rule whose source is not whole, and says which', () => {
    refused(rule({ sources: [{ book: 1, page: 3 }] }), 'rules.0.sources.0.quote');
    refused(rule({ sources: [{ book: 1, quote: 'x' }] }), 'rules.0.sources.0.page');
    refused(rule({ sources: [{ page: 2, quote: 'x' }] }), 'rules.0.sources.0.book');
  });

  it('keeps up to 6 conditions in a rule, each with one of five comparisons', () => {
    kept(rule({ when: [COND] }));
    kept(rule({ when: many(6, COND) }));
    refused(rule({ when: many(7, COND) }), 'rules.0.when');
    for (const cmp of ['<', '<=', '=', '>=', '>']) kept(rule({ when: [{ ...COND, cmp }] }));
    refused(rule({ when: [{ ...COND, cmp: '!=' }] }), 'rules.0.when.0.cmp');
    refused(rule({ when: [{ ...COND, cmp: '==' }] }), 'rules.0.when.0.cmp');
    refused(rule({ when: [without(COND, 'a')] }), 'rules.0.when.0.a');
    refused(rule({ when: [without(COND, 'cmp')] }), 'rules.0.when.0.cmp');
    refused(rule({ when: [without(COND, 'b')] }), 'rules.0.when.0.b');
    expect(calc(rule({ when: [{ ...COND, extra: 1 }] }))).toEqual({ card: rule({ when: [COND] }) });
  });

  it('keeps up to 4 gives, each to self, other, a pick or an otherThan', () => {
    const give = (to: unknown, points: unknown = 2) => ({ to, points });
    kept(rule({ give: [give('self')] }));
    kept(rule({ give: [give('other')] }));
    kept(rule({ give: [give({ pick: 'makers' })] }));
    kept(rule({ give: [give({ otherThan: 'makers' })] }));
    kept(rule({ give: many(4, give('self')) }));
    refused(rule({ give: many(5, give('self')) }), 'rules.0.give');
    refused(rule({ give: [give('minus')] }), 'rules.0.give.0.to');
    refused(rule({ give: [give({})] }), 'rules.0.give.0.to');
    refused(rule({ give: [give({ pick: '' })] }), 'rules.0.give.0.to');
    refused(rule({ give: [give({ pick: text(61) })] }), 'rules.0.give.0.to');
    refused(rule({ give: [give({ otherThan: '' })] }), 'rules.0.give.0.to');
    refused(rule({ give: [give({ otherThan: text(61) })] }), 'rules.0.give.0.to');
    refused(rule({ give: [give({ other: 'x' })] }), 'rules.0.give.0.to');
    refused(rule({ give: [{ points: 1 }] }), 'rules.0.give.0.to');
    refused(rule({ give: [{ to: 'self' }] }), 'rules.0.give.0.points');
    // a pick or otherThan keeps only its own field
    expect(calc(rule({ give: [give({ pick: 'p', x: 1 })] }))).toEqual({ card: rule({ give: [give({ pick: 'p' })] }) });
    expect(calc(rule({ give: [give({ otherThan: 'p', x: 1 })] }))).toEqual({
      card: rule({ give: [give({ otherThan: 'p' })] }),
    });
  });

  it('keeps up to 4 counters in a rule, each an id and a value to add', () => {
    const add = { id: 'bags', add: { in: 'tricks' } };
    kept(rule({ counters: [add] }));
    kept(rule({ counters: many(4, add) }));
    kept(rule({ counters: [{ id: text(60), add: 1 }] }));
    refused(rule({ counters: many(5, add) }), 'rules.0.counters');
    refused(rule({ counters: [{ id: '', add: 1 }] }), 'rules.0.counters.0.id');
    refused(rule({ counters: [{ id: text(61), add: 1 }] }), 'rules.0.counters.0.id');
    refused(rule({ counters: [{ id: 'bags' }] }), 'rules.0.counters.0.add');
    refused(rule({ counters: [{ add: 1 }] }), 'rules.0.counters.0.id');
    expect(calc(rule({ counters: [{ ...add, extra: 1 }] }))).toEqual({ card: rule({ counters: [add] }) });
  });

  it('keeps up to 4 counters of the card, each with an id, label, threshold and points', () => {
    const c = { id: 'bags', label: 'Bags', at: 10, points: -100 };
    kept(hands({ counters: [c] }));
    kept(hands({ counters: many(4, c) }));
    kept(hands({ counters: [{ ...c, at: 2 }] }));
    kept(hands({ counters: [{ ...c, at: MAX }] }));
    kept(hands({ counters: [{ ...c, points: -MAX }] }));
    kept(hands({ counters: [{ ...c, points: MAX }] }));
    kept(hands({ counters: [{ ...c, label: text(80), id: text(60) }] }));
    refused(hands({ counters: many(5, c) }), 'counters');
    refused(hands({ counters: [{ ...c, at: 1 }] }), 'counters.0.at');
    refused(hands({ counters: [{ ...c, at: MAX + 1 }] }), 'counters.0.at');
    refused(hands({ counters: [{ ...c, at: 2.5 }] }), 'counters.0.at');
    refused(hands({ counters: [{ ...c, points: -MAX - 1 }] }), 'counters.0.points');
    refused(hands({ counters: [{ ...c, points: MAX + 1 }] }), 'counters.0.points');
    refused(hands({ counters: [{ ...c, points: 1.5 }] }), 'counters.0.points');
    refused(hands({ counters: [{ ...c, label: '' }] }), 'counters.0.label');
    refused(hands({ counters: [{ ...c, label: text(81) }] }), 'counters.0.label');
    refused(hands({ counters: [{ ...c, id: '' }] }), 'counters.0.id');
    refused(hands({ counters: [{ ...c, id: text(61) }] }), 'counters.0.id');
    for (const key of Object.keys(c)) refused(hands({ counters: [without(c, key)] }), `counters.0.${key}`);
  });

  it('checks every side, input and counter label is plain text, naming it', () => {
    const bad = '<b>x</b>';
    const c = { id: 'bags', label: 'Bags', at: 10, points: -100 };
    flaw(hands({ sides: [bad, 'Them'] }), 'a side holds markup');
    flaw(hands({ sides: ['Us', bad] }), 'a side holds markup');
    flaw(input({ label: bad }), 'an input holds markup');
    flaw(hands({ inputs: [INPUT, { ...INPUT, label: bad }] }), 'an input holds markup');
    flaw(hands({ counters: [{ ...c, label: bad }] }), 'a counter holds markup');
    flaw(hands({ counters: [c, { ...c, label: bad }] }), 'a counter holds markup');
    flaw(input({ label: 'x.com' }), 'an input holds a link, an address or an @name');
    kept(hands({ counters: [c] }));
  });
});

// ---------------------------------------------------- a hand's value and condition

// A value nested `n` levels in, through the `a` or the `b` of an operation, or through a sum's `where`.
const viaA = (n: number): unknown => (n === 0 ? 1 : { op: '+', a: viaA(n - 1), b: 1 });
const viaB = (n: number): unknown => (n === 0 ? 1 : { op: '-', a: 1, b: viaB(n - 1) });
const viaWhere = (n: number): unknown => (n === 0 ? 1 : { sum: 'x', where: [{ a: viaWhere(n - 1), cmp: '=', b: 0 }] });
const viaWhereB = (n: number): unknown =>
  n === 0 ? 1 : { sum: 'x', where: [{ a: 0, cmp: '=', b: viaWhereB(n - 1) }] };
const points = (value: unknown) => rule({ give: [{ to: 'self', points: value }] });
const when = (value: unknown) => rule({ when: [{ a: value, cmp: '=', b: 0 }] });
const add = (value: unknown) => rule({ counters: [{ id: 'c', add: value }] });
const places: [string, (v: unknown) => object][] = [
  ['a give', points],
  ['a condition', when],
  ['a counter', add],
];

describe('a hand rule value', () => {
  it.each(places)('keeps a number, an input and a sum in %s', (_, at) => {
    kept(at(0));
    kept(at(7));
    kept(at(-7));
    kept(at(MAX));
    kept(at(-MAX));
    kept(at({ in: 'tricks' }));
    kept(at({ in: text(60) }));
    kept(at({ sum: 'tricks' }));
    kept(at({ sum: text(60) }));
    kept(at({ op: '+', a: 1, b: 2 }));
    kept(at({ op: '-', a: 1, b: 2 }));
    kept(at({ op: '*', a: 1, b: 2 }));
  });

  it.each(places)('refuses a number out of range, a fraction or a wrong shape in %s', (_, at) => {
    refused(at(MAX + 1));
    refused(at(-MAX - 1));
    refused(at(1.5));
    refused(at('3'));
    refused(at(null));
    refused(at({}));
    refused(at({ foo: 1 }));
    refused(at({ in: '' }));
    refused(at({ in: text(61) }));
    refused(at({ in: 1 }));
    refused(at({ sum: '' }));
    refused(at({ sum: text(61) }));
    refused(at({ op: '/', a: 1, b: 2 }));
    refused(at({ op: '+', a: 1 }));
    refused(at({ op: '+', b: 2 }));
    refused(at({ a: 1, b: 2 }));
    refused(at({ op: '+', a: 1.5, b: 2 }));
    refused(at({ op: '+', a: 1, b: MAX + 1 }));
    refused(at({ op: '+', a: -MAX - 1, b: 1 }));
  });

  it('keeps only the fields of an input, a sum and an operation', () => {
    expect(calc(points({ in: 'x', extra: 1 }))).toEqual({ card: points({ in: 'x' }) });
    expect(calc(points({ sum: 'x', extra: 1 }))).toEqual({ card: points({ sum: 'x' }) });
    expect(calc(points({ op: '+', a: 1, b: 2, extra: 1 }))).toEqual({ card: points({ op: '+', a: 1, b: 2 }) });
    expect(calc(points({ sum: 'x', where: [{ a: 1, cmp: '=', b: 2, extra: 1 }] }))).toEqual({
      card: points({ sum: 'x', where: [{ a: 1, cmp: '=', b: 2 }] }),
    });
  });

  it('keeps a sum with up to 6 conditions of its own, and without any', () => {
    const c = { a: { in: 'bid' }, cmp: '>', b: 0 };
    kept(points({ sum: 'tricks' }));
    kept(points({ sum: 'tricks', where: [] }));
    kept(points({ sum: 'tricks', where: [c] }));
    kept(points({ sum: 'tricks', where: many(6, c) }));
    refused(points({ sum: 'tricks', where: many(7, c) }));
    refused(points({ sum: 'tricks', where: c }));
    refused(points({ sum: 'tricks', where: [{ ...c, cmp: '!=' }] }));
    refused(points({ sum: 'tricks', where: [{ a: 1, cmp: '=' }] }));
    refused(points({ sum: 'tricks', where: [{ cmp: '=', b: 1 }] }));
    refused(points({ sum: 'tricks', where: [{ a: 1, b: 1 }] }));
    refused(points({ sum: 'tricks', where: [{ a: 1.5, cmp: '=', b: 1 }] }));
    refused(points({ sum: 'tricks', where: [{ a: 1, cmp: '=', b: MAX + 1 }] }));
  });

  describe.each(places)('nested in %s', (_, at) => {
    it.each([
      ['an operation through its a', viaA],
      ['an operation through its b', viaB],
      ['a sum through its where condition a', viaWhere],
      ['a sum through its where condition b', viaWhereB],
    ] as const)('keeps %s five deep, and refuses six', (__, chain) => {
      kept(at(chain(1)));
      kept(at(chain(4)));
      kept(at(chain(5)));
      refused(at(chain(6)));
      refused(at(chain(7)));
    });

    it('keeps a number at the bottom of the five levels, and refuses an input there', () => {
      const bottom = (leaf: unknown): unknown => ({
        op: '+',
        a: { op: '+', a: { op: '+', a: { op: '+', a: { op: '+', a: leaf, b: 1 }, b: 1 }, b: 1 }, b: 1 },
        b: 1,
      });
      kept(at(bottom(-MAX)));
      kept(at(bottom(MAX)));
      refused(at(bottom(MAX + 1)));
      refused(at(bottom(-MAX - 1)));
      refused(at(bottom({ in: 'x' })));
      refused(at(bottom({ sum: 'x' })));
      refused(at(bottom({ op: '+', a: 1, b: 1 })));
      kept(at({ op: '+', a: { in: 'x' }, b: { sum: 'y', where: [{ a: { in: 'z' }, cmp: '<', b: 1 }] } }));
    });
  });

  it('keeps a sum at the fifth level, with a number in its condition, and refuses an input in it', () => {
    // The level-1 sum's where conditions are at level 0, where only a number goes.
    const deep = (v: unknown): unknown => ({
      op: '+',
      a: {
        op: '+',
        a: { op: '+', a: { op: '+', a: { sum: 'x', where: [{ a: v, cmp: '=', b: v }] }, b: 1 }, b: 1 },
        b: 1,
      },
      b: 1,
    });
    kept(points(deep(4)));
    refused(points(deep({ in: 'x' })));
  });
});

describe('what a stored card can say, as a code card does', () => {
  const HANDS_TOTAL = { points: 26, moon: true };

  it('keeps a scoreboard’s round name, who went out and the hand’s total, and refuses others', () => {
    kept({ ...BOARD, roundName: 'Hole', wentOut: true, handTotal: HANDS_TOTAL });
    refused({ ...BOARD, roundName: 'Turn' }, 'roundName');
    refused({ ...BOARD, wentOut: 'yes' }, 'wentOut');
    refused({ ...BOARD, handTotal: { points: 0, moon: true } }, 'handTotal.points');
    refused({ ...BOARD, handTotal: { points: 26 } }, 'handTotal.moon');
    expect(readCard('calculator', JSON.stringify({ ...BOARD, roundName: 'Turn' }))).toBeNull();
    expect(readCard('calculator', JSON.stringify({ ...BOARD, wentOut: 1 }))).toBeNull();
    expect(readCard('calculator', JSON.stringify({ ...BOARD, handTotal: { points: 26 } }))).toBeNull();
  });

  it('keeps a hand input’s total and buttons', () => {
    kept(input({ total: 13, buttons: true }));
    refused(input({ total: 1.5 }), 'inputs.0.total');
    refused(input({ buttons: 'yes' }), 'inputs.0.buttons');
    expect(readCard('calculator', JSON.stringify(input({ total: 'all' })))).toBeNull();
    expect(readCard('calculator', JSON.stringify(input({ buttons: 1 })))).toBeNull();
  });

  it('keeps a setup card’s word that nobody starts', () => {
    const setup = {
      counts: [2],
      levels: false,
      nobodyStarts: true,
      lines: [{ id: 's', text: ['Shuffle.'], counts: null, level: null, starts: false, ...AT }],
    };
    expect(storedCard('setup', setup)).toEqual({ card: setup });
    expect(readCard('setup', JSON.stringify(setup))).not.toBeNull();
    expect(readCard('setup', JSON.stringify({ ...setup, nobodyStarts: 'yes' }))).toBeNull();
  });
});
