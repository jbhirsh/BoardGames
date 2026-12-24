// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { rateNote } from '../utils/generatedPads';

const note = (label: string, count: number, points: number) =>
  rateNote({
    id: 'x',
    label,
    rate: { count, points },
    held: null,
    sources: [{ book: 1, page: 1, quote: 'q' }],
  });

describe('rateNote', () => {
  it('keeps the label as it is for more than one', () => {
    expect(note('Unused food', 2, 1)).toBe('2 unused food = 1 pt');
    expect(note('Eggs', 3, 2)).toBe('3 eggs = 2 pts');
  });

  it.each([
    ['Eggs', '1 egg = 1 pt'],
    ['Food on cards', '1 food on card = 1 pt'],
    ['Tucked cards', '1 tucked card = 1 pt'],
    ['Berries', '1 berry = 1 pt'],
    ['Boxes', '1 box = 1 pt'],
    ['Wishes', '1 wish = 1 pt'],
    ['Prizes', '1 prize = 1 pt'],
    ['Churches', '1 church = 1 pt'],
    ['Unused food', '1 unused food = 1 pt'],
    ['Bonus', '1 bonus = 1 pt'],
    ['Boss', '1 boss = 1 pt'],
    ['Basis', '1 basis = 1 pt'],
    ['Dishes of fish', '1 dishes of fish = 1 pt'],
    ['Cities and tiles', '1 cities and tile = 1 pt'],
    ['Seats', '1 seat = 1 pt'],
    ['Sixes and seats', '1 sixes and seat = 1 pt'],
  ])('says one of %s in the singular', (label, said) => {
    expect(note(label, 1, 1)).toBe(said);
  });

  it('says pt for one point and pts otherwise', () => {
    expect(note('Eggs', 1, 1)).toContain('= 1 pt');
    expect(note('Eggs', 1, -1)).toContain('= -1 pts');
  });

  it('never throws and only changes the end of the label for a count of one', async () => {
    await fc.assert(
      fc.property(
        fc.string({ minLength: 1 }),
        fc.integer({ min: 2, max: 99 }),
        fc.integer({ min: -9, max: 9 }),
        (label, count, pts) => {
          expect(note(label, count, pts)).toBe(`${count} ${label.toLowerCase()} = ${pts} ${pts === 1 ? 'pt' : 'pts'}`);
          expect(note(label, 1, pts).startsWith('1 ')).toBe(true);
        },
      ),
    );
  });
});
