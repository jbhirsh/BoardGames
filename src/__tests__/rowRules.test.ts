// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DOMINION, DUEL, SEVEN_WONDERS, TICKET_TO_RIDE, type PadField } from '../data/pads';
import { specFromSheet } from '../data/sheetPads';
import type { RuleLine } from '../data/scoreCalculators';
import { fieldsFor } from '../utils/pad';
import { rowRules } from '../utils/rowRules';
import cards from '../../test-fixtures/score-pads.json';

const row = (label: string, extras: Partial<PadField> = {}): PadField => ({
  id: label,
  label,
  input: 'number',
  ...extras,
});
const lines = (...texts: string[]): RuleLine[] => texts.map((text) => ({ text }));
/** Each row's lines, as their first words. */
const found = (fields: readonly PadField[], rules: readonly RuleLine[]) =>
  Object.fromEntries([...rowRules(fields, rules)].map(([id, own]) => [id, own.map((l) => l.text)]));

const approved = (...keys: (keyof typeof cards)[]): RuleLine[] =>
  keys.flatMap((key) =>
    (cards[key] as { rules: { text: string; end?: boolean; outcome?: string | null }[] }).rules.map((r) => ({
      text: r.text,
      outcome: r.end || r.outcome ? ('neither' as const) : null,
    })),
  );

describe('the rules about each row', () => {
  it.each([
    ['7 Wonders', SEVEN_WONDERS.fields, approved('7-wonders|scoring')],
    ['7 Wonders Duel', DUEL.fields, approved('7-wonders|7-wonders-duel|scoring')],
    ['Dominion', DOMINION.fields, approved('dominion|scoring', 'dominion|intrigue|scoring')],
    ['Ticket to Ride', fieldsFor(TICKET_TO_RIDE, new Set(['usa'])), approved('ticket-to-ride|scoring')],
    ['Europe', fieldsFor(TICKET_TO_RIDE, new Set(['europe'])), approved('ticket-to-ride|europe|scoring')],
  ])('are found for every row of %s', (_, fields, rules) => {
    const none = [...rowRules(fields, rules)].filter(([, own]) => own.length === 0).map(([id]) => id);
    expect(none).toEqual([]);
  });

  it('are those with the most of its name, each given to the row it names best', () => {
    const rules = lines(
      'Score the points on each of your bird cards.',
      'Each egg on your bird cards is worth 1 point.',
      'Each Duchy is worth 3 points.',
      'Each box of dishes is worth 2 points.',
    );
    expect(
      found([row('Bird cards'), row('Eggs on bird cards'), row('Duchies'), row('Dishes'), row('Gold')], rules),
    ).toEqual({
      'Bird cards': [rules[0].text],
      'Eggs on bird cards': [rules[1].text],
      Duchies: [rules[2].text],
      Dishes: [rules[3].text],
      Gold: [],
    });
  });

  it('go to the row a line names first, once each', () => {
    const duke = 'Each Duke is worth 1 victory point for every Duchy you have.';
    const rules = lines('Each Duchy is worth 3 victory points.', duke, 'Each Duchy is worth 3 victory points.');
    expect(found([row('Duchies'), row('Duke')], rules)).toEqual({ Duchies: [rules[0].text], Duke: [duke] });
  });

  it('leave out a line on its name that says nothing of points', () => {
    const rules = lines('Each Bruise is worth -1 point.', 'The round is over when the last Bruise is given out.');
    expect(found([row('Bruises')], rules)).toEqual({ Bruises: [rules[0].text] });
  });

  it.each([
    ...['1 point', '2 points', '1 VP', '2 VPs', 'one XP', 'score', 'scores', 'scored', 'worth', 'count', 'counts'],
    ...['value', 'bonus', 'earn', 'earns', 'cost', 'costs', 'final scoring', '$3'],
  ])('take in a line that talks of points as “%s”', (words) => {
    const about = `If you end with a Bruise: ${words}.`;
    expect(found([row('Bruises')], lines(about, 'If you end with a Bruise: put it back.'))).toEqual({
      Bruises: [about],
    });
  });

  it.each(
    'add adds are can cost costs count counts does draw draws earn earns gain gains get gets give gives has have if is may must score scores take takes when'.split(
      ' ',
    ),
  )('are not about what comes after the verb “%s”', (verb) => {
    const own = 'Each Dark Bruise is worth 1 point.';
    expect(found([row('Dark Bruises')], lines(own, `Players ${verb} a Bruise.`))).toEqual({ 'Dark Bruises': [own] });
  });

  it('give a line to the row it names first and best, and only that one', () => {
    const both = 'Red blue fish and bird: 1 point.';
    expect(found([row('Blue fish'), row('Red bird')], lines(both))).toEqual({ 'Blue fish': [], 'Red bird': [both] });
    const shared = 'Red bird: 1 point.';
    expect(found([row('Red bird'), row('Red fish')], lines(shared))).toEqual({ 'Red bird': [shared], 'Red fish': [] });
    const taken = 'Red bird or fish: 1 point.';
    expect(found([row('Red bird'), row('Fish')], lines(taken))).toEqual({ 'Red bird': [taken], Fish: [] });
  });

  it('are not about a row by a word any row can have, or that two rows share', () => {
    expect(found([row('Bird cards')], lines('The cards go back in the box.'))).toEqual({ 'Bird cards': [] });
    expect(found([row('Total')], lines('The total goes on the board.'))).toEqual({ Total: [] });
    expect(found([row('Red birds'), row('Blue birds'), row('Gold')], lines('Birds never move.'))).toEqual({
      'Red birds': [],
      'Blue birds': [],
      Gold: [],
    });
  });

  it('need more than a row’s one word in passing', () => {
    const [own, passing] = ['Each antler is worth 1 point.', 'Gain 1 point when you pass an elk.'];
    expect(found([row('Elks', { rule: /antler/ })], lines(own, passing))).toEqual({ Elks: [own] });
  });

  it('hide none that names a row, however it is worded', () => {
    const rules = lines(
      'At the end of the game, add the points of each Destination Ticket you completed.',
      'At the end of the game, subtract the points of each Destination Ticket you did not.',
      'Each Station lets you use a route of another player to complete a Destination Ticket.',
      'Score 4 points for each Train Station you have not used.',
      'You draw more tickets on your turn.',
    );
    const [made, missed, use, kept] = rules.map((l) => l.text);
    const europe = found(fieldsFor(TICKET_TO_RIDE, new Set(['europe'])), rules);
    expect(europe['tickets']).toEqual([made, missed]);
    expect(europe['stations']).toEqual([use, kept]);
  });

  it('take in each line with a row’s own word as its subject, and no other', () => {
    const [round, blue, elks, elkCard, tree, long] = [
      'At the end of each round, score that goal.',
      'Blue goal side: score 1 point per item.',
      'Elk groups score by size.',
      'Two of the elk cards:\n- Card A: straight lines\n- Card B: the shapes shown',
      'Each tree scores 1 point.',
      'Whenever anyone at all plays a big card near an elk, wait.',
    ];
    const rules = lines(round, blue, elks, elkCard, tree, long);
    expect(found([row('End-of-round goals'), row('Elk groups'), row('Trees')], rules)).toEqual({
      'End-of-round goals': [round, blue],
      'Elk groups': [elks, elkCard],
      Trees: [tree],
    });
  });

  it('are the ones for its own size, in a sentence or a table', () => {
    const [any, short, long] = [
      'Score a route as soon as you claim it.',
      'A route of 1 space scores 1 point, and 3 spaces score 4 points.',
      'A route of 4 spaces scores 7 points, and 6 spaces score 15 points.',
    ];
    const table = 'Routes score by length:\n| Cars | Points |\n| 3 | 4 |\n| 4 | 7 |';
    const four = row('4-train routes', { rule: /route/i });
    expect(found([four], lines(any, short, long, table))).toEqual({
      '4-train routes': [any, long, 'Routes score by length:\n| Cars | Points |\n| 4 | 7 |'],
    });
    const symbols = '| Symbols | Points |\n| 1 | 1 |\n| 2 | 4 |';
    expect(found([row('Gears', { rule: /Symbols/ })], lines(symbols))).toEqual({ Gears: [symbols] });
  });

  it('read a size however the rule or its table is laid out', () => {
    const its = (label: string, ...texts: string[]) => found([row(label, { rule: /./ })], lines(...texts))[label];
    // Two digits are one size, and a size is only at the start of a name.
    expect(its('12-train routes', 'Routes of 10 cars score well.', 'Routes of 12 cars do too.')).toEqual([
      'Routes of 12 cars do too.',
    ]);
    expect(its('Routes of 4-6 cars', 'Routes of 9 cars score well.')).toEqual(['Routes of 9 cars score well.']);
    // One point is no size.
    const plain = ['Each route scores 1 point.', 'Each route scores 1 VP.', 'Each scores 2 points.', 'Or 2 VPs.'];
    expect(its('4-train routes', ...plain)).toEqual(plain);
    expect(its('10-card sets', '|2|5|\n|10|30|', '|  2  |  5  |\n|  10  |  30  |')).toEqual([
      '|10|30|',
      '|  10  |  30  |',
    ]);
    // A table of other sizes is dropped. One by something else is kept whole.
    expect(its('5-card sets', '| 3 | 4 |\n| 4 | 7 |', '| Red | 4 |\n| Blue | 7 |')).toEqual([
      '| Red | 4 |\n| Blue | 7 |',
    ]);
  });

  it('leave out how the game ends and who wins a tie', () => {
    const rules: RuleLine[] = [
      { text: 'Each Stone is worth 1 point.' },
      { text: 'The Stones run out.', outcome: 'neither' },
      { text: 'In a tie on points, the player with the most Stones wins.' },
    ];
    expect(found([row('Stones left')], rules)).toEqual({ 'Stones left': [rules[0].text] });
  });

  it('are the ones a row says are its own, or its name’s once those are reworded', () => {
    const rules = lines('Compare shields each Age.', 'Military: add up your points.');
    expect(found([row('Military', { rule: /shield/ })], rules)).toEqual({ Military: rules.map((l) => l.text) });
    const other = lines('Compare shields each Age.', 'Add up your points.');
    expect(found([row('Military', { rule: /shield/ })], other)).toEqual({ Military: [other[0].text] });
    expect(found([row('Military', { rule: /swords/ })], rules)).toEqual({ Military: [rules[1].text] });
  });

  it('use a name of common words whole, and not what is in brackets', () => {
    const rules = lines('VP tokens are worth their VP.', 'Each tile counts.');
    expect(found([row('Points on the track (each tile)')], rules)).toEqual({ 'Points on the track (each tile)': [] });
    expect(found([row('Total VP')], rules)).toEqual({ 'Total VP': [rules[0].text] });
  });

  it('come after what a running total on the board is', () => {
    const card = {
      direction: 'high' as const,
      categories: ['Points on the scoring track', 'Tracked goods'].map((label) => ({
        id: label,
        label,
        rate: null,
        held: null,
      })),
    };
    expect(specFromSheet(card, 'seti').fields.map((f) => [f.track, f.note])).toEqual([
      [true, 'Where your marker ended, before the end bonuses'],
      [undefined, undefined],
    ]);
  });

  it('are named for a stored sheet whose labels differ from its rules', () => {
    const card = {
      direction: 'high' as const,
      categories: [{ id: 'who', label: 'Identities guessed correctly', rate: { count: 1, points: 7 }, held: null }],
    };
    const rules = lines('Each player receives 7 points for each other player they correctly identify.');
    expect(found(specFromSheet(card, 'suspicion').fields, rules)).toEqual({ who: [rules[0].text] });
    expect(found(specFromSheet(card, 'another-game').fields, rules)).toEqual({ who: [] });
    expect(specFromSheet(card, 'ark-nova').unit).toBe('VP');
    expect(specFromSheet(card, 'suspicion').unit).toBeUndefined();
  });

  it('are found for Forest Shuffle’s trees, one line a species or all in one', () => {
    const { fields } = specFromSheet(
      { direction: 'high', categories: [{ id: 'trees', label: 'Trees', rate: null, held: null }] },
      'forest-shuffle',
    );
    const other = 'Each Moss scores 10 points, but only if you have at least 10 trees.';
    const apart = ['Each Linden tree scores 1 point.', 'Horse Chestnuts score as a set.'];
    const merged = '**Trees** score by species:\n- Each Linden: 1 point\n- Each Beech: 5 points';
    expect(found(fields, lines(...apart, other))).toEqual({ trees: apart });
    expect(found(fields, lines(merged, other))).toEqual({ trees: [merged] });
  });
});
