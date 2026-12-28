// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DOMINION, DUEL, SEVEN_WONDERS, specFromSheet, TICKET_TO_RIDE, type PadField } from '../data/pads';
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
      'Bird cards': [rules[0]!.text],
      'Eggs on bird cards': [rules[1]!.text],
      Duchies: [rules[2]!.text],
      Dishes: [rules[3]!.text],
      Gold: [],
    });
  });

  it('leave out how the game ends and who wins a tie', () => {
    const rules: RuleLine[] = [
      { text: 'Each Stone is worth 1 point.' },
      { text: 'The Stones run out.', outcome: 'neither' },
      { text: 'In a tie on points, the player with the most Stones wins.' },
    ];
    expect(found([row('Stones left')], rules)).toEqual({ 'Stones left': [rules[0]!.text] });
  });

  it('are the ones a row says are its own, or its name’s once those are reworded', () => {
    const rules = lines('Compare shields each Age.', 'Military: add up your tokens.');
    expect(found([row('Military', { rule: /shield/ })], rules)).toEqual({ Military: [rules[0]!.text] });
    expect(found([row('Military', { rule: /swords/ })], rules)).toEqual({ Military: [rules[1]!.text] });
  });

  it('use a name of common words whole, and not what is in brackets', () => {
    const rules = lines('VP tokens are worth their VP.', 'Each tile counts.');
    expect(found([row('Points on the track (each tile)')], rules)).toEqual({ 'Points on the track (each tile)': [] });
    expect(found([row('Total VP')], rules)).toEqual({ 'Total VP': [rules[0]!.text] });
  });

  it('are named for a stored sheet whose labels differ from its rules', () => {
    const card = {
      direction: 'high' as const,
      categories: [{ id: 'who', label: 'Identities guessed correctly', rate: { count: 1, points: 7 }, held: null }],
    };
    const rules = lines('Each player receives 7 points for each other player they correctly identify.');
    expect(found(specFromSheet(card, 'suspicion').fields, rules)).toEqual({ who: [rules[0]!.text] });
    expect(found(specFromSheet(card, 'another-game').fields, rules)).toEqual({ who: [] });
    expect(specFromSheet(card, 'ark-nova').unit).toBe('VP');
    expect(specFromSheet(card, 'suspicion').unit).toBeUndefined();
  });
});
