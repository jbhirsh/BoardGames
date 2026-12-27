// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ARKHAM, AZUL, DUEL, specFromSheet } from '../data/pads';
import { fieldPoints, padPlaces, padTotals, pointsNote } from '../utils/pad';

const field = (spec: typeof AZUL, id: string) => spec.fields.find((f) => f.id === id)!;

describe("the one pad's sums", () => {
  it('counts a field as typed, or so many points for every so many', () => {
    expect(fieldPoints(field(AZUL, 'track'), '41')).toBe(41);
    expect(fieldPoints(field(AZUL, 'colors'), '2')).toBe(20);
    expect(fieldPoints(field(DUEL, 'coins'), '8')).toBe(2);
    expect(fieldPoints(field(DUEL, 'coins'), undefined)).toBe(0);
    expect(fieldPoints(field(ARKHAM, 'terror'), '4')).toBe(-4);
  });

  it('says what a count comes to, and nothing for a number typed as is', () => {
    expect(pointsNote(field(AZUL, 'track'))).toBeNull();
    expect(pointsNote(field(DUEL, 'coins'))).toBe('3 coins = 1 pt');
  });

  it('breaks a tie on the named field', () => {
    const sheets = [
      padTotals(AZUL, { track: '10', rows: '1' }),
      padTotals(AZUL, { track: '8', rows: '2' }),
      padTotals(AZUL, {}),
    ];
    expect(sheets.map((s) => s.total)).toEqual([12, 12, 0]);
    expect(padPlaces(AZUL, sheets)).toEqual([2, 1, 3]);
  });

  it('ranks the lowest first where low wins, and gives a held box to its holder', () => {
    const spec = specFromSheet(
      {
        direction: 'low',
        categories: [
          { id: 'cards', label: 'Cards left', rate: null, held: null },
          { id: 'bonus', label: 'Bonus', rate: null, held: 5 },
        ],
      },
      'some-game',
    );
    const sheets = [padTotals(spec, { cards: '3' }, ['bonus']), padTotals(spec, { cards: '4' })];
    expect(sheets).toEqual([
      { points: [3, 5], total: 8 },
      { points: [4, 0], total: 4 },
    ]);
    expect(padPlaces(spec, sheets)).toEqual([2, 1]);
    expect(pointsNote(spec.fields[1])).toBeNull();
  });
});
