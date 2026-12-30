// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ARKHAM,
  DOMINION,
  DUEL,
  SEVEN_WONDERS,
  TACO_VS_BURRITO,
  TICKET_TO_RIDE,
  type PadField,
  type PadSpec,
} from '../data/pads';
import { specFromSheet } from '../data/sheetPads';
import {
  choicesOf,
  entered,
  fieldPoints,
  fieldsFor,
  padPlaces,
  padTies,
  padTotals,
  pressKey,
  sumText,
  amount,
  unitIn,
  ticketsIn,
  type PadKey,
  type PadValues,
} from '../utils/pad';
import { places } from '../utils/standings';

/** A running total off the board, then lines that score a few points each and break a tie. */
const TILES: PadSpec = {
  sides: 'players',
  best: 'high',
  fields: [
    { id: 'track', label: 'Score track', input: 'number', track: true, note: 'Where your marker ended' },
    { id: 'rows', label: 'Full rows', input: 'count', points: { each: 2 }, max: 5 },
    { id: 'columns', label: 'Full columns', input: 'count', points: { each: 7 }, max: 5 },
    { id: 'colors', label: 'Full colors', input: 'count', points: { each: 10 }, max: 5 },
  ],
  ties: [{ id: 'rows' }],
};

const row = (spec: PadSpec, id: string): PadField => spec.fields.find((f) => f.id === id)!;
/** A row's points for a number typed in it. */
const points = (spec: PadSpec, id: string, text?: string, others: PadValues = {}) =>
  fieldPoints(row(spec, id), { ...others, ...(text !== undefined && { [id]: text }) });
const total = (spec: PadSpec, options: string[], values: PadValues) =>
  padTotals(fieldsFor(spec, new Set(options)), values).total;

describe('a row’s points', () => {
  it('are the number typed, or so many for every so many', () => {
    expect(points(TILES, 'track', '41')).toBe(41);
    expect(points(TILES, 'colors', '2')).toBe(20);
    expect(points(DUEL, 'coins', '8')).toBe(2);
    expect(points(DUEL, 'coins')).toBe(0);
    expect(points(ARKHAM, 'terror', '4')).toBe(-4);
    expect(points(SEVEN_WONDERS, 'military', '-3')).toBe(-3);
  });

  it('are so many times the square, or another row’s count, where the card says', () => {
    const each = (points: PadField['points'], values: PadValues) =>
      fieldPoints({ id: 'a', label: 'A', input: 'number', points }, values);
    expect(each({ each: 2, squared: true }, { a: '3' })).toBe(18);
    expect(each({ each: 2, of: 'b' }, { a: '3', b: '5' })).toBe(30);
  });

  it('are 0, never −0, for none of something that costs points', () => {
    expect(Object.is(points(DOMINION, 'curses'), 0)).toBe(true);
  });

  it('are the made tickets less the missed ones', () => {
    expect(points(TICKET_TO_RIDE, 'tickets', '21+8-9')).toBe(20);
    expect(points(TICKET_TO_RIDE, 'tickets', '-9')).toBe(-9);
    expect(points(TICKET_TO_RIDE, 'tickets', '12+')).toBe(12);
    expect(points(TICKET_TO_RIDE, 'tickets')).toBe(0);
  });

  it('are a meal’s Ingredients less its Tummy Aches, doubled for each Hot Sauce Boss', () => {
    const meal = { ingredients: '+3+2+3', aches: '-2' };
    expect(points(TACO_VS_BURRITO, 'ingredients', '+3+2+3')).toBe(8);
    expect(points(TACO_VS_BURRITO, 'aches', '-2-1')).toBe(-3);
    expect(['', '1', '2'].map((sauce) => total(TACO_VS_BURRITO, [], { ...meal, sauce }))).toEqual([6, 12, 24]);
    // Tummy Aches double too
    expect(total(TACO_VS_BURRITO, [], { ingredients: '+1', aches: '-3', sauce: '1' })).toBe(-4);
    expect(total(TACO_VS_BURRITO, [], { sauce: '2' })).toBe(0);
  });

  it('are the card’s for a tick or for its holder, and none otherwise', () => {
    expect(points(TICKET_TO_RIDE, 'longest', '1')).toBe(10);
    expect(points(TICKET_TO_RIDE, 'longest', '0')).toBe(0);
    const road: PadField = { id: 'road', label: 'Longest Road', input: 'holder', points: { each: 2 } };
    expect(fieldPoints(road, {}, true)).toBe(2);
    expect(fieldPoints(road, {})).toBe(0);
  });

  it('are what a new player starts with until something is typed', () => {
    expect(points(TICKET_TO_RIDE, 'stations')).toBe(12);
    expect(points(TICKET_TO_RIDE, 'stations', '1')).toBe(4);
    expect(entered(row(TICKET_TO_RIDE, 'stations'), {})).toBe('3');
    expect(entered(row(TILES, 'track'), {})).toBe('');
  });

  it('square each science symbol and add 7 for each set of all three', () => {
    const science = (tablets: string, compasses: string, gears: string) => {
      const values = { tablets, compasses, gears };
      return ['tablets', 'compasses', 'gears', 'sets'].map((id) => points(SEVEN_WONDERS, id, undefined, values));
    };
    expect(science('3', '', '')).toEqual([9, 0, 0, 0]);
    expect(science('2', '1', '1')).toEqual([4, 1, 1, 7]);
    expect(science('4', '2', '3')).toEqual([16, 4, 9, 14]);
  });

  it('count another row where the card does: Gardens the deck by tens, Duke the Duchies', () => {
    expect(points(DOMINION, 'gardens', '2', { deck: '39' })).toBe(6);
    expect(points(DOMINION, 'gardens', '2', { deck: '9' })).toBe(0);
    expect(points(DOMINION, 'gardens', '2')).toBe(0);
    expect(points(DOMINION, 'duke', '2', { duchies: '3' })).toBe(6);
    expect(Object.is(points(DOMINION, 'deck', '39'), 0)).toBe(true);
  });
});

describe('the tickets in a square', () => {
  it('are each one’s points and whether it was made, one still being typed included', () => {
    expect(ticketsIn('21+8-9')).toEqual([
      { points: '21', made: true },
      { points: '8', made: true },
      { points: '9', made: false },
    ]);
    expect(ticketsIn('-9')).toEqual([{ points: '9', made: false }]);
    expect(ticketsIn('21-')).toEqual([
      { points: '21', made: true },
      { points: '', made: false },
    ]);
    expect(ticketsIn('')).toEqual([]);
  });
});

describe('a player’s total', () => {
  it('scores Ticket to Ride’s routes by the printed table, each map its own lengths', () => {
    const each = (map: string) =>
      fieldsFor(TICKET_TO_RIDE, new Set([map]))
        .filter((f) => f.cars)
        .map((f) => [f.cars, f.points!.each]);
    expect(each('usa')).toEqual([
      [1, 1],
      [2, 2],
      [3, 4],
      [4, 7],
      [5, 10],
      [6, 15],
    ]);
    expect(each('europe')).toEqual([
      [1, 1],
      [2, 2],
      [3, 4],
      [4, 7],
      [6, 15],
      [8, 21],
    ]);
    const values = { 'route-4': '2', tickets: '12-8', longest: '1', stations: '2' };
    expect(total(TICKET_TO_RIDE, ['usa'], values)).toBe(28);
    expect(total(TICKET_TO_RIDE, ['europe'], values)).toBe(36);
  });

  it('scores Dominion’s base cards, and the Kingdom cards in the game alone', () => {
    const values = { estates: '3', duchies: '3', provinces: '4', curses: '2', gardens: '2', deck: '39', duke: '2' };
    expect(total(DOMINION, [], values)).toBe(3 + 9 + 24 - 2);
    expect(total(DOMINION, ['gardens'], values)).toBe(34 + 6);
    expect(total(DOMINION, ['duke', 'gardens'], values)).toBe(34 + 6 + 6);
    expect(total(DOMINION, ['harem', 'mill', 'nobles'], { harem: '1', mill: '3', nobles: '2' })).toBe(2 + 3 + 4);
  });

  it('comes with each row’s points, a held card’s to its holder', () => {
    const { fields } = specFromSheet(
      {
        direction: 'low',
        categories: [
          { id: 'cards', label: 'Cards left', rate: null, held: null },
          { id: 'bonus', label: 'Bonus', rate: null, held: 5 },
        ],
      },
      'some-game',
    );
    expect(padTotals(fields, { cards: '3' }, ['bonus'])).toEqual({ points: [3, 5], total: 8 });
    expect(padTotals(fields, { cards: '4' })).toEqual({ points: [4, 0], total: 4 });
  });
});

describe('places', () => {
  const placed = (spec: PadSpec, options: string[], players: PadValues[]) => {
    const fields = fieldsFor(spec, new Set(options));
    const ties = padTies(
      spec,
      fields,
      players.map((values) => ({ values, holds: [] })),
    );
    return padPlaces(
      spec,
      players.map((v) => padTotals(fields, v).total),
      ties,
    );
  };

  it('break a tie on the named row', () => {
    expect(placed(TILES, [], [{ track: '10', rows: '1' }, { track: '8', rows: '2' }, {}])).toEqual([2, 1, 3]);
  });

  it('put the lowest first where low wins, its tie-break the lower too', () => {
    const spec: PadSpec = {
      sides: 'players',
      best: 'low',
      fields: [
        { id: 'a', label: 'A', input: 'number' },
        { id: 'b', label: 'B', input: 'number' },
      ],
      ties: [{ id: 'a' }],
    };
    expect(placed(spec, [], [{ a: '9' }, { a: '3' }])).toEqual([2, 1]);
    expect(
      placed(
        spec,
        [],
        [
          { a: '5', b: '1' },
          { a: '2', b: '4' },
        ],
      ),
    ).toEqual([2, 1]);
  });

  it('break a 7 Wonders tie on the coins themselves, not their points', () => {
    expect(placed(SEVEN_WONDERS, [], [{ coins: '3' }, { coins: '5' }])).toEqual([2, 1]);
  });

  it('break a Ticket to Ride tie on tickets made, then in Europe stations, then the longest path', () => {
    const players: { values: PadValues; holds: string[] }[] = [
      { values: { tickets: '5+3-2+', longest: '1', stations: '1' }, holds: [] },
      { values: { tickets: '6', stations: '3' }, holds: [] },
    ];
    const ties = (map: string) => padTies(TICKET_TO_RIDE, fieldsFor(TICKET_TO_RIDE, new Set([map])), players);
    expect(ties('usa').map((t) => [t.label, t.values])).toEqual([
      ['tickets completed', [2, 1]],
      ['the longest path card', [10, 0]],
    ]);
    expect(ties('europe').map((t) => [t.label, t.values])).toEqual([
      ['tickets completed', [2, 1]],
      ['stations kept', [1, 3]],
      ['the longest path card', [10, 0]],
    ]);
    const [made, , card] = ties('europe');
    expect(made.show).toBeUndefined();
    expect([card.show!(10), card.show!(0)]).toEqual(['has it', "doesn't"]);
    expect(places([50, 50], ties('europe').slice(1))).toEqual([2, 1]);
  });

  it('name a tie-break by its row, a held card counting for its holder, and need none', () => {
    const spec: PadSpec = {
      sides: 'players',
      best: 'high',
      fields: [{ id: 'road', label: 'Longest Road', input: 'holder', points: { each: 2 } }],
      ties: [{ id: 'road' }],
    };
    const players = [
      { values: {}, holds: [] },
      { values: {}, holds: ['road'] },
    ];
    expect(padTies(spec, spec.fields, players)).toEqual([{ label: 'Longest Road', values: [0, 2] }]);
    expect(padTies(DOMINION, DOMINION.fields, players)).toEqual([]);
  });
});

describe('the sum over the keys', () => {
  const says = (spec: PadSpec, id: string, text?: string, others: PadValues = {}) =>
    sumText(row(spec, id), { ...others, ...(text !== undefined && { [id]: text }) }, spec.unit ?? 'points');

  it('says what one is worth, or the row’s own note, until something is typed', () => {
    expect(says(TILES, 'columns')).toBe('7 points each');
    expect(says(ARKHAM, 'terror')).toBe('−1 point each');
    expect(says(DUEL, 'coins')).toBe('1 VP for every 3');
    expect(says(SEVEN_WONDERS, 'coins')).toBe('1 VP for every 3 coins');
    expect(says(SEVEN_WONDERS, 'gears')).toBe('Worth its count, squared');
    expect(says(DOMINION, 'duke', '0', { duchies: '3' })).toBe('1 VP for every Duchy');
    expect(says(TICKET_TO_RIDE, 'tickets')).toBe('+ made, − missed');
  });

  it('shows the multiplication, or the division for a rate', () => {
    expect(says(TILES, 'columns', '2')).toBe('2 × 7 points');
    expect(says(ARKHAM, 'terror', '4')).toBe('4 × −1 point');
    expect(says(SEVEN_WONDERS, 'gears', '3')).toBe('3 × 3 VP');
    expect(says(DOMINION, 'gardens', '2', { deck: '39' })).toBe('2 × 3 VP');
    expect(says(DUEL, 'coins', '8')).toBe('8 ÷ 3 × 1 VP');
    const pairs: PadField = { id: 'p', label: 'Pairs', input: 'number', points: { each: 5, per: 2 } };
    expect(sumText(pairs, { p: '6' }, 'points')).toBe('6 ÷ 2 × 5 points');
  });

  it('shows a meal card by card, and what its Hot Sauce Bosses make of it', () => {
    const meal = { ingredients: '+3+2+3', aches: '-2' };
    expect(says(TACO_VS_BURRITO, 'ingredients', '+3+2+3')).toBe('3 + 2 + 3 points');
    expect(says(TACO_VS_BURRITO, 'aches', '-2-1')).toBe('−2 − 1 points');
    expect(says(TACO_VS_BURRITO, 'sauce', '0', meal)).toBe('Each one doubles the meal');
    expect(says(TACO_VS_BURRITO, 'sauce', '2', meal)).toBe('6 × 4 = 24 points');
  });

  it('shows the tickets as they are added and taken off', () => {
    expect(says(TICKET_TO_RIDE, 'tickets', '21+8-9')).toBe('21 + 8 − 9 points');
    expect(says(TICKET_TO_RIDE, 'tickets', '-9+8')).toBe('−9 + 8 points');
    expect(says(TICKET_TO_RIDE, 'tickets', '21+')).toBe('21 +');
  });

  it('is the note alone for points typed as they are, a deck’s size, or a card held', () => {
    expect(says(TILES, 'track', '9')).toBe('Where your marker ended');
    expect(says(SEVEN_WONDERS, 'wonder', '9')).toBe('');
    expect(says(DOMINION, 'deck', '39')).toBe('For Gardens');
    expect(says(TICKET_TO_RIDE, 'longest', '1')).toBe('Everyone tied scores it');
    const road: PadField = { id: 'road', label: 'Longest Road', input: 'holder', points: { each: 2 } };
    expect(sumText(road, {}, 'points')).toBe('');
  });
});

describe('what the points are called', () => {
  const unit = (...texts: string[]) => unitIn(texts.map((text) => ({ text })));

  it('is what the rules mention most', () => {
    expect(unit('Each Estate is worth 1 victory point.')).toBe('VP');
    expect(unit('Each Estate is worth 1 VP.')).toBe('VP');
    expect(unit('Each milestone is worth 5 VPs.', 'Count the VPs on your cards.', 'Ten points.')).toBe('VP');
    expect(unit('Move along the victory point track.', 'Each tile scores 1 point.', 'Score 4 points.')).toBe('points');
    expect(unit('Each container earns $3.', 'Each loan costs $11.', 'The most points win.')).toBe('$');
    expect(unit()).toBe('points');
  });

  it('is singular for one, and a dollar sign goes first', () => {
    expect([1, -1, 2, 0].map((n) => amount(n, 'points'))).toEqual(['1 point', '−1 point', '2 points', '0 points']);
    expect([1, 6].map((n) => amount(n, 'VP'))).toEqual(['1 VP', '6 VP']);
    expect([3, 0, -11].map((n) => amount(n, '$'))).toEqual(['$3', '$0', '−$11']);
    expect(amount(1, 'stars')).toBe('1 star');
  });
});

describe('a key pressed', () => {
  const track = row(TILES, 'track');
  const military = row(SEVEN_WONDERS, 'military');
  const tickets = row(TICKET_TO_RIDE, 'tickets');
  const type = (field: PadField, from: string, ...keys: PadKey[]) =>
    keys.reduce((text, key, i) => pressKey(field, text, key, i === 0), from);

  it('adds each digit as a card of its own, and deletes a card whole', () => {
    const cards = row(TACO_VS_BURRITO, 'ingredients');
    expect(type(cards, '', '3', '0', '2')).toBe('+3+2');
    expect(type(cards, '+3', '1', '+', '-')).toBe('+3+1');
    expect(type(row(TACO_VS_BURRITO, 'aches'), '', '2', '1')).toBe('-2-1');
    expect(type(cards, '+3+2+1', 'delete')).toBe('+3+2');
    expect(type(cards, '+1'.repeat(23), '2', '3')).toBe(`${'+1'.repeat(23)}+2`);
  });

  it('adds a digit, replacing what a square just opened had, with no leading 0', () => {
    expect(type(track, '', '4', '2')).toBe('42');
    expect(type(track, '17', '4', '2')).toBe('42');
    expect(pressKey(track, '1', '7', false)).toBe('17');
    expect(type(track, '', '0', '7')).toBe('7');
    expect(type(track, '', '1', '0', '0')).toBe('100');
  });

  it('stops at the most a row takes', () => {
    expect(type(track, '', '9', '9', '9', '9', '1')).toBe('9999');
    expect(type(row(DOMINION, 'estates'), '', '9', '9', '1')).toBe('99');
    expect(type(military, '', '-', '9', '9', '9', '9', '1')).toBe('-9999');
  });

  it('deletes the last digit, or all of a square just opened', () => {
    expect(pressKey(track, '42', 'delete', false)).toBe('4');
    expect(pressKey(track, '42', 'delete', true)).toBe('');
  });

  it('turns a number below zero and back, before or after its digits', () => {
    expect(type(military, '', '-', '3')).toBe('-3');
    expect(type(military, '-', '3')).toBe('-3');
    expect(type(military, '', '3', '-')).toBe('-3');
    expect(type(military, '-3', '-')).toBe('3');
    expect(type(military, '', '0', '-', '6')).toBe('-6');
    expect(pressKey(military, '3', '+', false)).toBe('3');
  });

  it('starts another ticket at a sign, or at a digit in a square just opened', () => {
    expect(type(tickets, '', '2', '1', '+', '8', '-', '9')).toBe('21+8-9');
    expect(type(tickets, '21', '8')).toBe('21+8');
    expect(type(tickets, '21+', '8')).toBe('21+8');
    expect(type(tickets, '21+', '-')).toBe('21-');
    expect(type(tickets, '', '-', '9')).toBe('-9');
  });

  it('holds a ticket to two digits, and deletes the last thing typed even in a square just opened', () => {
    expect(type(tickets, '', '2', '1', '5')).toBe('21');
    expect(type(tickets, '', '2', '1', '+', '1', '0', '5')).toBe('21+10');
    expect(type(tickets, '21+8', 'delete')).toBe('21+');
  });
});

describe('a key for each number', () => {
  it('is for a row that takes five or fewer, or a card held or not', () => {
    expect(choicesOf(row(TILES, 'rows'))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(choicesOf(row(TICKET_TO_RIDE, 'stations'))).toEqual([0, 1, 2, 3]);
    expect(choicesOf(row(TICKET_TO_RIDE, 'longest'))).toEqual([0, 1]);
    expect(choicesOf({ id: 'road', label: 'Road', input: 'holder' })).toEqual([0, 1]);
    expect(choicesOf(row(DOMINION, 'estates'))).toBeNull();
    expect(choicesOf(row(TILES, 'track'))).toBeNull();
  });
});
