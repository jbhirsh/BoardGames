// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SEVEN_WONDERS, TICKET_TO_RIDE, type PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { fieldsFor } from '../utils/pad';
import { groupRules } from '../utils/ruleGroups';

const row = (label: string, extras: Partial<PadField> = {}): PadField => ({
  id: label,
  label,
  input: 'number',
  ...extras,
});
const lines = (...texts: string[]): RuleLine[] => texts.map((text) => ({ text }));
/** Each group's rules under its name. */
const grouped = (rules: readonly RuleLine[], fields?: readonly PadField[]) =>
  groupRules(rules, fields).map((g) => [g.name, ...g.lines.map((l) => l.text)]);

const EGGS = row('Eggs', { icon: { picture: 'egg' } });
const COINS = row('Coins', { icon: { picture: 'coin' } });

describe('the groups of a game’s Scoring Rules', () => {
  it('run from how it ends to its general rules, the sheet’s rows between in their order', () => {
    const rules: RuleLine[] = [
      { text: 'Count everything twice.' },
      { text: '**Optional rule:** play three games.' },
      { text: 'Each coin is worth 2 points.' },
      { text: 'Each egg is worth 1 point.' },
      { text: 'A tie goes to the tied player with the most eggs.' },
      { text: 'The cat explodes', outcome: 'lose' },
      { text: 'Most points', outcome: 'win' },
      { text: 'The deck runs out', outcome: 'neither' },
    ];
    expect(grouped(rules, [EGGS, COINS])).toEqual([
      ['The game ends when', 'The deck runs out'],
      ['You win when', 'Most points'],
      ['You lose when', 'The cat explodes'],
      ['Ties', 'A tie goes to the tied player with the most eggs.'],
      ['Eggs', 'Each egg is worth 1 point.'],
      ['Coins', 'Each coin is worth 2 points.'],
      ['Optional rules', 'Play three games.'],
      ['General rules', 'Count everything twice.'],
    ]);
  });

  it('call a game’s rules Scoring when it has no sheet, and nothing when they are all it has', () => {
    const rules: RuleLine[] = [{ text: 'A match is 1 point.' }, { text: 'Most points', outcome: 'win' }];
    expect(grouped(rules)).toEqual([
      ['You win when', 'Most points'],
      ['Scoring', 'A match is 1 point.'],
    ]);
    expect(grouped(rules.slice(0, 1))).toEqual([[null, 'A match is 1 point.']]);
    expect(grouped(rules.slice(1))).toEqual([['You win when', 'Most points']]);
    expect(grouped([])).toEqual([]);
  });

  it('take a rule for a tie only when its first sentence is about one', () => {
    const about = ['If 2 players tie, they duel.', 'Players tied for the lead share it.'];
    const not = [
      'Name the First Citizen. If tied, the first player picks.',
      '**After the vote:**\n- A tie: Nobody dies',
    ];
    expect(grouped(lines(...not, ...about))).toEqual([
      ['Ties', ...about],
      ['Scoring', ...not],
    ]);
  });

  it('carry a row’s picture, and leave it out where the row has none', () => {
    const rules = lines('Each egg is worth 1 point.', 'Each leaf is worth 1 point.', 'Each gem is worth 1 point.');
    const drawn = row('Gems', { icon: { glyph: 'star', tint: 'blue' } as PadField['icon'] });
    expect(groupRules(rules, [EGGS, row('Leaves', { rule: /leaf/ }), drawn]).map((g) => g.pictures)).toEqual([
      ['egg'],
      [],
      [],
    ]);
  });

  it('drop an opening that only repeats the heading, and keep one that adds to it', () => {
    const field = row('Civilian (Blue)', { short: 'Civilian', rule: /civilian/i });
    const rules = lines(
      '**Civilian structures:** add their points.',
      'Civilian (blue): each scores.',
      'Civilian buildings of stone: each scores 2 points.',
    );
    expect(grouped(rules, [field])).toEqual([
      ['Civilian (Blue)', 'Add their points.', 'Each scores.', 'Civilian buildings of stone: each scores 2 points.'],
    ]);
  });

  it('keep an opening with only some of the heading’s words, or that is not at the start', () => {
    const field = row('Red cubes (each)', { rule: /red/i });
    const kept = ['Red tokens: 2 points each.', 'Score well. Red cubes: 1 point each.'];
    expect(grouped(lines(...kept, 'Red cubes: 1 point.'), [field])).toEqual([
      ['Red cubes (each)', ...kept, '1 point.'],
    ]);
  });

  it('are not optional for a rule that mentions an optional one', () => {
    const rule = 'Play it twice, by the optional rule: whoever leads goes last.';
    expect(grouped(lines(rule, 'Each egg is worth 1 point.'), [EGGS])).toEqual([
      ['Eggs', 'Each egg is worth 1 point.'],
      ['General rules', rule],
    ]);
  });

  it('drop the heading’s own words from an ending that starts with them', () => {
    const ends = (text: string): RuleLine => ({ text, outcome: 'neither' });
    expect(grouped([ends('The game ends when either happens.'), ends('The game ends after a round.')])).toEqual([
      ['The game ends when', 'Either happens.', 'The game ends after a round.'],
    ]);
  });

  it('keep the words of a rule that starts with its heading but is no ending', () => {
    const [tie, happens] = ['Ties go to the player with the most coins.', 'Scoring happens at the end.'];
    expect(grouped(lines(tie, happens))).toEqual([
      ['Ties', tie],
      ['Scoring', happens],
    ]);
  });

  it('take an opening only with a space after it, and not from a rule bold to its end', () => {
    const rules = ['Optional rule:', '**Optional rule:**Play twice.', '**Optional rule: play twice.**'];
    expect(grouped(lines(...rules, 'Optional rule: play once.'))).toEqual([
      ['Optional rules', 'Play once.'],
      ['Scoring', ...rules],
    ]);
  });

  it('tag a row whose every rule is optional, rather than saying so in each', () => {
    const rules = lines('**Optional rule:** a Spirit card scores.', 'Optional rule: a Spirit card may score twice.');
    const [spirit] = groupRules(rules, [row('Spirit card', { rule: /Spirit/ })]);
    expect(spirit).toMatchObject({ name: 'Spirit card', optional: true });
    expect(spirit!.lines.map((l) => l.text)).toEqual(['A Spirit card scores.', 'A Spirit card may score twice.']);
    const [mixed] = groupRules(
      [...rules, ...lines('A Spirit card is 1 point.')],
      [row('Spirit card', { rule: /Spirit/ })],
    );
    expect(mixed).not.toHaveProperty('optional');
    expect(mixed!.lines[0]!.text).toBe('**Optional rule:** a Spirit card scores.');
  });

  it('give a rule on several rows to the one with rules of its own, or name them all', () => {
    const [bear, elk] = [row('Bear', { rule: /bear/i }), row('Elk pairs', { short: 'Elk', rule: /elk/i })];
    const both = 'Bear and elk score 1 point.';
    expect(grouped(lines(both), [bear, elk])).toEqual([['Bear, Elk', both]]);
    expect(grouped(lines(both, 'Each elk is 3 points.'), [bear, elk])).toEqual([
      ['Elk pairs', both, 'Each elk is 3 points.'],
    ]);
  });

  it('bring rows together under the topic their rules open with, not under when they apply', () => {
    const fields = [row('Gears', { rule: /gear/ }), row('Coins', { rule: /coin/ }), row('Sets', { rule: /set/ })];
    const of = (opening: string) =>
      lines(`**${opening}:** each gear scores.`, 'A coin is 1.', `${opening}: a set is 7.`);
    expect(groupRules(of('Science'), fields)).toMatchObject([
      { name: 'Science', rows: 'Gears, Sets', lines: lines('Each gear scores.', 'A set is 7.') },
      { name: 'Coins', lines: lines('A coin is 1.') },
    ]);
    for (const when of ['Solo', 'For 2 players'])
      expect(groupRules(of(when), fields).map((g) => g.name)).toEqual(['Gears', 'Coins', 'Sets']);
    for (const topic of ['Bonus for 2', 'For every symbol'])
      expect(groupRules(of(topic), fields).map((g) => g.name)).toEqual([topic, 'Coins']);
    expect(groupRules([...of('Science')].reverse(), fields)[0]).toMatchObject({ name: 'Science', rows: 'Gears, Sets' });
  });

  it('put a row under one topic only', () => {
    const fields = [row('Alpha', { rule: /Alpha/ }), row('Beta', { rule: /Beta/ }), row('Gamma', { rule: /Gamma/ })];
    const rules = lines('Sea: Alpha scores.', 'Sea: Beta scores.', 'Air: Beta floats.', 'Air: Gamma floats.');
    expect(groupRules(rules, fields).map((g) => [g.name, g.rows])).toEqual([
      ['Sea', 'Alpha, Beta'],
      ['Gamma', undefined],
    ]);
  });

  it('call Ticket to Ride’s lengths its train routes', () => {
    const fields = fieldsFor(TICKET_TO_RIDE, new Set(['usa']));
    const routes = 'Score a route as soon as you claim it, by its length:\n| Cars | Points |\n| 1 | 1 |\n| 2 | 2 |';
    expect(grouped(lines(routes), fields)).toEqual([['Train routes', routes]]);
    const europe = lines(
      'Score a route as soon as you claim it.',
      'A route of 1 space scores 1 point.',
      'A route of 2 spaces scores 2 points and 8 spaces score 21 points.',
    );
    expect(groupRules(europe, fieldsFor(TICKET_TO_RIDE, new Set(['europe'])))).toMatchObject([
      { name: 'Train routes', lines: europe },
    ]);
    const mixed = [row('Short', { cars: 1, rule: /route/ }), row('Ferries', { rule: /route|ferry/ })];
    expect(grouped(lines('Each route scores.'), mixed)).toEqual([['Short, Ferries', 'Each route scores.']]);
    expect(grouped(lines('Each route scores.', 'A ferry is 2.'), mixed)).toEqual([
      ['Ferries', 'Each route scores.', 'A ferry is 2.'],
    ]);
  });

  it('lose none of 7 Wonders’ rules', () => {
    const rules = lines(
      'Science: for each of the three symbols, identical symbols score their number squared.',
      'Science: each group of 3 different symbols scores 7 victory points.',
      'Treasury: score 1 victory point for every 3 coins.',
      'Victory points are counted only at the end of Age III.',
    );
    const groups = groupRules(rules, SEVEN_WONDERS.fields);
    expect(groups.map((g) => [g.name, g.lines.length])).toEqual([
      ['Treasury', 1],
      ['Science', 2],
      ['General rules', 1],
    ]);
  });
});
