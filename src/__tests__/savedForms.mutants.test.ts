// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isBlankBoard, readBoardSave } from '../utils/generatedPads';
import { isBlankHands, readHandsSave } from '../utils/handScore';

// The half-typed round a saved game keeps (#780): which saved forms are read back, exactly.

describe('a scoreboard’s saved form', () => {
  const game = { names: ['A', 'B', 'C'], rounds: [[1, 2, 3]], started: true };
  const form = { boxes: ['4', '', ''], out: null as number | null, moon: -1, named: [] as (number | null)[] };
  const read = (draft: unknown) => readBoardSave({ ...game, draft }, { min: 2, max: 4 });

  it.each([
    form,
    { ...form, out: 0 },
    { ...form, out: 2 },
    { ...form, moon: 0 },
    { ...form, moon: 2 },
    { ...form, named: [0, null, 2] },
  ])('keeps %j', (draft) => {
    expect(read(draft)).toEqual({ ...game, draft });
  });

  it.each([
    undefined,
    null,
    'form',
    7,
    { ...form, boxes: undefined },
    { ...form, boxes: 'abc' },
    { ...form, boxes: { length: 3, every: true } },
    { ...form, boxes: ['4', ''] },
    { ...form, boxes: ['4', '', '', ''] },
    { ...form, boxes: ['4', '', 5] },
    { ...form, out: undefined },
    { ...form, out: -1 },
    { ...form, out: 3 },
    { ...form, out: 1.5 },
    { ...form, out: '1' },
    { ...form, moon: null },
    { ...form, moon: -2 },
    { ...form, moon: 3 },
    { ...form, moon: 0.5 },
    { ...form, moon: '1' },
    { ...form, named: undefined },
    { ...form, named: 'ab' },
    { ...form, named: [0, 3] },
    { ...form, named: [undefined] },
  ])('drops %j and keeps the game', (draft) => {
    expect(read(draft)).toStrictEqual(game);
  });

  it('is blank only with every box empty, nobody out, nobody shooting the moon and nobody named', () => {
    const blank = { boxes: ['', ''], out: null, moon: -1, named: [null] };
    expect(isBlankBoard(blank)).toBe(true);
    expect(isBlankBoard({ ...blank, boxes: ['', '1'] })).toBe(false);
    expect(isBlankBoard({ ...blank, out: 0 })).toBe(false);
    expect(isBlankBoard({ ...blank, moon: 0 })).toBe(false);
    expect(isBlankBoard({ ...blank, named: [null, 0] })).toBe(false);
  });
});

describe('a hands game’s saved form', () => {
  const game = { names: ['A', 'B'], rounds: [], started: true };
  const form = { hand: { w: '1' }, seats: [{ n: '2' }, {}] };
  const read = (draft: unknown) => readHandsSave({ ...game, draft }, 2);

  it('keeps a form of text for this table, and one with no inputs', () => {
    expect(read(form)).toEqual({ ...game, draft: form });
    const empty = { hand: {}, seats: [{}, {}] };
    expect(read(empty)).toEqual({ ...game, draft: empty });
  });

  it.each([
    undefined,
    null,
    'form',
    7,
    { ...form, hand: undefined },
    { ...form, hand: null },
    { ...form, hand: 'w' },
    { ...form, hand: ['1'] },
    { ...form, hand: { w: '1', n: 2 } },
    { ...form, seats: undefined },
    { ...form, seats: 'ab' },
    { ...form, seats: { length: 2, every: true } },
    { ...form, seats: [{}] },
    { ...form, seats: [{}, {}, {}] },
    { ...form, seats: [{}, null] },
    { ...form, seats: [{}, { n: 2 }] },
  ])('drops %j and keeps the game', (draft) => {
    expect(read(draft)).toStrictEqual(game);
  });

  it('is blank only when no hand or seat input holds text', () => {
    expect(isBlankHands({ hand: {}, seats: [{}, {}] })).toBe(true);
    expect(isBlankHands({ hand: { w: '' }, seats: [{ n: '' }] })).toBe(true);
    expect(isBlankHands({ hand: { w: '', x: '1' }, seats: [{}] })).toBe(false);
    expect(isBlankHands({ hand: {}, seats: [{}, { n: '2' }] })).toBe(false);
  });
});
