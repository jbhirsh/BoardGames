// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { boardStanding, boardTarget, rateNote, readBoardSave, handIssue, moonShooter } from '../utils/generatedPads';
import type { CalculatorJson } from '../data/gameCards';
import { opensScorePad } from '../utils/subPages';
import { readCards } from '../data/gameCards';
import { specFromSheet } from '../data/sheetPads';
import { fieldPoints, padTotals } from '../utils/pad';

// A stored sheet card's sums, as the one pad works them out.
type SheetCard = Extract<CalculatorJson, { type: 'sheet' }>;
const spec = (card: SheetCard) => specFromSheet(card, 'card');
const categoryPoints = (category: SheetCard['categories'][number], typed: string | undefined) =>
  fieldPoints(
    spec({ type: 'sheet', direction: 'high', categories: [category] }).fields[0],
    typed === undefined ? {} : { [category.id]: typed },
  );
const sheetTotals = (card: SheetCard, values: Record<string, string>, holds: readonly string[] = []) =>
  padTotals(spec(card).fields, values, holds);

const SRC = { sources: [{ book: 1, page: 1, quote: 'q' }] };
type Board = Extract<CalculatorJson, { type: 'scoreboard' }>;
const board = (over: Partial<Board> = {}): Board => ({
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: null,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  ...SRC,
  ...over,
});

describe('boardStanding', () => {
  it('ends at the target, crowning the best total', () => {
    const s = boardStanding(
      board({ target: 10 }),
      [
        [4, 3],
        [7, 2],
      ],
      2,
    );
    expect(s).toEqual({ totals: [11, 5], over: true, leaders: [0] });
    expect(boardStanding(board({ target: 10 }), [[4, 3]], 2).over).toBe(false);
  });

  it('ends after its set rounds, and the lowest wins where the card says low', () => {
    const rules = board({ rounds: 2, direction: 'low' });
    expect(boardStanding(rules, [[4, 3]], 2).over).toBe(false);
    expect(
      boardStanding(
        rules,
        [
          [4, 3],
          [1, 2],
        ],
        2,
      ),
    ).toEqual({ totals: [5, 5], over: true, leaders: [0, 1] });
  });

  it('counts down from the start to the target', () => {
    const rules = board({ start: 50, target: 0 });
    expect(boardStanding(rules, [[-20, -10]], 2)).toEqual({ totals: [30, 40], over: false, leaders: [1] });
    expect(
      boardStanding(
        rules,
        [
          [-20, -10],
          [-30, 0],
        ],
        2,
      ).over,
    ).toBe(true);
  });

  it('never ends by itself with no target and no rounds', () => {
    expect(boardStanding(board(), [[1, 2]], 2).over).toBe(false);
  });

  it('has totals of the start plus the rounds, for any rounds', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 3, maxLength: 3 })),
        fc.integer({ min: -9, max: 9 }),
        (rounds, start) => {
          const { totals, leaders } = boardStanding(board({ start }), rounds, 3);
          totals.forEach((t, i) => expect(t).toBe(start + rounds.reduce((a, r) => a + r[i], 0)));
          for (const i of leaders) expect(totals[i]).toBe(Math.max(...totals));
        },
      ),
    );
  });
});

describe('boardStanding, at its edges', () => {
  it('marks the lowest total where the card says low, and the highest otherwise', () => {
    const rounds = [[4, 9, 6]];
    expect(boardStanding(board({ direction: 'low' }), rounds, 3).leaders).toEqual([0]);
    expect(boardStanding(board({ direction: 'high' }), rounds, 3).leaders).toEqual([1]);
  });

  it('is not over before a round is played, whatever the start and target', () => {
    expect(boardStanding(board({ start: 20, target: 10 }), [], 2).over).toBe(false);
    expect(boardStanding(board({ start: 10, target: 20 }), [], 2).over).toBe(false);
    expect(boardStanding(board({ start: 10, target: 10 }), [], 2).over).toBe(false);
    expect(boardStanding(board({ rounds: 1 }), [], 2).over).toBe(false);
    expect(boardStanding(board({ rounds: 1 }), [[0, 0]], 2).over).toBe(true);
  });

  it('is over on reaching the target exactly, up or down', () => {
    expect(boardStanding(board({ target: 10 }), [[10, 3]], 2).over).toBe(true);
    expect(boardStanding(board({ target: 10 }), [[9, 3]], 2).over).toBe(false);
    expect(boardStanding(board({ start: 20, target: 10 }), [[-10, -3]], 2).over).toBe(true);
    expect(boardStanding(board({ start: 20, target: 10 }), [[-9, -3]], 2).over).toBe(false);
  });

  it('counts up when the start is the target itself', () => {
    expect(boardStanding(board({ start: 10, target: 10 }), [[5, 5]], 2).over).toBe(true);
    expect(boardStanding(board({ start: 10, target: 10 }), [[-5, -5]], 2).over).toBe(false);
  });
});

describe('score sheet points', () => {
  const rate = { id: 'f', label: 'Food', rate: { count: 2, points: 1 }, held: null, ...SRC };
  it('turns a count into points by its rate, in whole groups', () => {
    expect(categoryPoints(rate, '5')).toBe(2);
    expect(categoryPoints(rate, '')).toBe(0);
    expect(categoryPoints({ ...rate, rate: null, held: null }, '7')).toBe(7);
    const sheet = {
      type: 'sheet' as const,
      direction: 'high' as const,
      categories: [rate, { ...rate, id: 'b', rate: null, held: null }],
    };
    expect(sheetTotals(sheet, { f: '5', b: '30' })).toEqual({ points: [2, 30], total: 32 });
  });

  it('scores each whole group at the rate’s points, and says the rate in words', () => {
    const dear = { ...rate, label: 'Gold', rate: { count: 3, points: 2 }, held: null };
    expect(categoryPoints(dear, '7')).toBe(4);
    expect(rateNote({ ...rate, label: 'Unused Food', rate: { count: 2, points: 1 }, held: null })).toBe(
      '2 unused food = 1 pt',
    );
    expect(rateNote({ ...dear, rate: { count: 3, points: 2 }, held: null })).toBe('3 gold = 2 pts');
  });

  it('never gives negative points for a rate', async () => {
    await fc.assert(
      fc.property(fc.integer(), (n) => {
        expect(categoryPoints(rate, String(n))).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});

describe('readBoardSave', () => {
  const seats = { min: 2, max: 4 };
  it('reads what the pad writes and nothing else, never throwing', async () => {
    expect(readBoardSave({ names: ['a', 'b'], rounds: [[1, 2]], started: true }, seats)).not.toBeNull();
    expect(readBoardSave({ names: ['a'], rounds: [], started: true }, seats)).toBeNull();
    expect(readBoardSave({ names: ['a', 'b'], rounds: [[1]], started: true }, seats)).toBeNull();
    expect(readBoardSave(null, seats)).toBeNull();
    await fc.assert(fc.property(fc.anything(), (v) => void readBoardSave(v, seats)));
  });

  it('takes as many players as the game seats, and no more', () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
    const save = (n: number) => ({ names: names(n), rounds: [Array(n).fill(1)], started: false });
    expect(readBoardSave(save(4), seats)).not.toBeNull();
    expect(readBoardSave(save(5), seats)).toBeNull();
  });

  it('refuses a name that is no text, a started that is no boolean, and a round with one bad number', () => {
    const ok = { names: ['a', 'b'], rounds: [[1, 2]], started: true };
    expect(readBoardSave({ ...ok, names: ['a', 2] }, seats)).toBeNull();
    expect(readBoardSave({ ...ok, names: [1, 'b'] }, seats)).toBeNull();
    expect(readBoardSave({ ...ok, started: 'yes' }, seats)).toBeNull();
    expect(readBoardSave({ ...ok, started: undefined }, seats)).toBeNull();
    expect(readBoardSave({ ...ok, rounds: [[1, 2.5]] }, seats)).toBeNull();
    expect(readBoardSave({ ...ok, rounds: [[1, 'x']] }, seats)).toBeNull();
    expect(readBoardSave({ ...ok, rounds: [[1, 2], [1]] }, seats)).toBeNull();
    expect(
      readBoardSave(
        {
          ...ok,
          rounds: [
            [1, 2],
            [3, 4],
          ],
        },
        seats,
      ),
    ).toEqual({
      ...ok,
      rounds: [
        [1, 2],
        [3, 4],
      ],
    });
  });
});

describe('opensScorePad with the approved cards', () => {
  const cards = readCards([
    {
      gameId: 'uno',
      kind: 'calculator',
      body: JSON.stringify({
        type: 'sheet',
        direction: 'high',
        categories: [{ id: 'a', label: 'A', rate: null, held: null, ...SRC }],
      }),
    },
    { gameId: 'risk', kind: 'calculator', body: JSON.stringify({ type: 'none', why: 'No score', sources: [] }) },
  ]);
  it('opens a playable one or a note saying why there is none, waits for the collection, and refuses the rest', () => {
    expect(opensScorePad('uno', undefined, { collectionStatus: 'loaded', cards })).toBe(true);
    expect(opensScorePad('risk', undefined, { collectionStatus: 'loaded', cards })).toBe(true);
    expect(opensScorePad('pandemic', undefined, { collectionStatus: 'loaded', cards })).toBe(false);
    expect(opensScorePad('risk', undefined, { collectionStatus: 'loading', cards })).toBe(true);
    expect(opensScorePad('uno', 'part', { collectionStatus: 'loaded', cards })).toBe(false);
    expect(opensScorePad('uno', undefined)).toBe(false);
  });
});

describe('boardTarget', () => {
  it('is the card’s target for a count it does not list, and its own for one it does', () => {
    const b = board({ target: 9, targetByCount: [{ players: 3, target: 5 }] });
    expect(boardTarget(b, 2)).toBe(9);
    expect(boardTarget(b, 3)).toBe(5);
    expect(boardTarget(board(), 3)).toBeNull();
  });
  it('ends the game at the target for the players', () => {
    const b = board({
      targetByCount: [
        { players: 2, target: 3 },
        { players: 3, target: 2 },
      ],
    });
    expect(boardStanding(b, [[3, 0]], 2).over).toBe(true);
    expect(boardStanding(b, [[2, 0, 0]], 3).over).toBe(true);
    expect(boardStanding(b, [[2, 0]], 2).over).toBe(false);
  });
});

describe('sheetTotals with a held category', () => {
  const sheet = {
    type: 'sheet' as const,
    direction: 'high' as const,
    categories: [
      { id: 'a', label: 'A', rate: null, held: null, ...SRC },
      { id: 'road', label: 'Road', rate: null, held: 2, ...SRC },
    ],
  };
  it('counts a held category only for the player who holds it, whatever was typed', () => {
    expect(sheetTotals(sheet, { a: '3', road: '9' }, ['road'])).toEqual({ points: [3, 2], total: 5 });
    expect(sheetTotals(sheet, { a: '3', road: '9' })).toEqual({ points: [3, 0], total: 3 });
  });
});

describe('a hand of a set total', () => {
  const total = { points: 26, moon: true };

  it('names a shooter only for a hand where one scores nothing and everyone else the whole', () => {
    expect(moonShooter([26, 0, 26], 26)).toBe(1);
    for (const round of [
      [0, 26, 13],
      [0, 0, 26],
      [26, 26, 26],
    ])
      expect(moonShooter(round, 26), round.join()).toBeNull();
  });

  it('waits on a blank box only while the hand is short of its total', () => {
    expect(handIssue(['1', ''], total)).toBeNull();
    expect(handIssue(['', ''], total)).toBeNull();
    expect(handIssue(['1', '2'], total)).toBe('These add up to 3. A hand holds 26.');
  });

  it('asks about the moon when one box holds the whole hand', () => {
    expect(handIssue(['26', '0', '0', '0'], total)).toContain('did they shoot the moon?');
    expect(handIssue(['26', '', '', ''], total)).toContain('did they shoot the moon?');
    expect(handIssue(['20', '6'], total)).toBeNull();
    expect(handIssue(['26', '1'], total)).toBe('These add up to 27. A hand holds 26.');
    expect(handIssue(['26', '0'], { ...total, moon: false })).toBeNull();
  });
});
