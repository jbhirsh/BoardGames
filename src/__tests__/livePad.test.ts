// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CATAN, CATAN_CITIES_AND_KNIGHTS } from '../data/pads';
import {
  addColor,
  blocked,
  canTakeBack,
  diceTalk,
  liveTotal,
  liveWinner,
  madeOf,
  newGame,
  nextColor,
  readLiveSave,
  rollCounts,
  step,
  toggle,
  topRoll,
} from '../utils/livePad';

const piece = (id: string, spec = CATAN) => spec.pieces.find((p) => p.id === id)!;
const [ROAD, ARMY] = CATAN.awards;

describe("a live pad's game", () => {
  it('starts every player with the pieces on the board', () => {
    const game = newGame(CATAN, 3);
    expect([0, 1, 2].map((i) => liveTotal(CATAN, game, i))).toEqual([2, 2, 2]);
    expect(liveTotal(CATAN_CITIES_AND_KNIGHTS, newGame(CATAN_CITIES_AND_KNIGHTS, 3), 0)).toBe(3);
  });

  it('turns a settlement into a city, and back', () => {
    const up = step(newGame(CATAN, 3), 1, piece('cities'), 1);
    expect(up.hands[1]).toMatchObject({ settlements: 1, cities: 1 });
    expect(liveTotal(CATAN, up, 1)).toBe(3);
    expect(up.hands[0]).toMatchObject({ settlements: 2, cities: 0 });
    expect(step(up, 1, piece('cities'), -1).hands[1]).toMatchObject({ settlements: 2, cities: 0 });
  });

  it('blocks what the box has run out of, or has nothing to stand on', () => {
    let game = newGame(CATAN, 3);
    expect(blocked(CATAN, game, 0, piece('cities'))).toBeNull();
    for (let i = 0; i < 3; i++) game = step(game, 0, piece('settlements'), 1);
    expect(blocked(CATAN, game, 0, piece('settlements'))).toBe('All 5 are out');
    game = step(step(game, 0, piece('cards'), 1), 0, piece('cards'), 1);
    game = { ...game, hands: [game.hands[0], { ...game.hands[1], cards: 3 }, game.hands[2]] };
    expect(blocked(CATAN, game, 2, piece('cards'))).toBe('All 5 are shown');
    const bare = { ...game, hands: [{ settlements: 0, cities: 0, cards: 0 }] };
    expect(blocked(CATAN, bare, 0, piece('cities'))).toBe('Needs a settlement');
  });

  it('takes back a city only where its settlement can return', () => {
    const game = { hands: [{ settlements: 5, cities: 1, cards: 0 }], held: {} };
    expect(canTakeBack(CATAN, game, 0, piece('cities'))).toBe(false);
    expect(canTakeBack(CATAN, game, 0, piece('settlements'))).toBe(true);
    expect(canTakeBack(CATAN, game, 0, piece('cards'))).toBe(false);
    expect(canTakeBack(CATAN, step(game, 0, piece('settlements'), -1), 0, piece('cities'))).toBe(true);
  });

  it('keeps a metropolis on a city', () => {
    const spec = CATAN_CITIES_AND_KNIGHTS;
    const metropolis = piece('metropolises', spec);
    const one = step(newGame(spec, 3), 0, metropolis, 1);
    expect(liveTotal(spec, one, 0)).toBe(5);
    expect(blocked(spec, one, 0, metropolis)).toBe('Needs a city');
    expect(canTakeBack(spec, one, 0, piece('cities', spec))).toBe(false);
    expect(canTakeBack(spec, one, 0, metropolis)).toBe(true);
  });

  it('gives an award to one player at a time', () => {
    const mine = toggle(newGame(CATAN, 3), 0, ROAD);
    expect(liveTotal(CATAN, mine, 0)).toBe(4);
    const theirs = toggle(mine, 2, ROAD);
    expect([0, 2].map((i) => liveTotal(CATAN, theirs, i))).toEqual([2, 4]);
    expect(toggle(theirs, 2, ROAD).held).toEqual({});
  });

  it('names the first player at the target, and what their points are made of', () => {
    let game = toggle(toggle(newGame(CATAN, 3), 1, ROAD), 1, ARMY);
    expect(liveWinner(CATAN, game)).toBe(-1);
    for (let i = 0; i < 4; i++) game = step(game, 1, piece('cards'), 1);
    expect(liveWinner(CATAN, game)).toBe(1);
    expect(madeOf(CATAN, game, 1)).toBe('2 settlements, 4 cards, Road, Army');
    expect(madeOf(CATAN, step(newGame(CATAN, 3), 0, piece('cities'), 1), 0)).toBe('1 settlement, 1 city');
  });

  it('counts the rolls against the odds', () => {
    const counts = rollCounts([7, 7, 2, 7, 12, 6]);
    expect(counts.find((c) => c.roll === 7)).toEqual({ roll: 7, count: 3, expected: 1 });
    expect(counts.map((c) => c.count).reduce((a, b) => a + b)).toBe(6);
  });

  it('reads back only a game it could have saved', () => {
    const save = { names: ['A', 'B', 'C'], colors: [2, 0, 5], game: newGame(CATAN, 3), rolls: [8], started: true };
    expect(readLiveSave(CATAN, save)).toEqual(save);
    const bad = [
      null,
      'x',
      { ...save, names: ['A'] },
      { ...save, names: ['A', 'B', 3] },
      { ...save, colors: undefined },
      { ...save, colors: [0, 1] },
      { ...save, colors: [0, 1, 1] },
      { ...save, colors: [0, 1, 6] },
      { ...save, game: undefined },
      { ...save, game: { hands: save.game.hands.slice(1), held: {} } },
      { ...save, game: { hands: [{}, {}, {}], held: {} } },
      { ...save, game: { ...save.game, held: { road: 3 } } },
      { ...save, game: { ...save.game, held: null } },
      { ...save, rolls: [13] },
      { ...save, rolls: 'none' },
      { ...save, started: 'yes' },
    ];
    for (const value of bad) expect(readLiveSave(CATAN, value)).toBeNull();
  });
});

describe("Catan's colours and dice", () => {
  it('gives a seat the next colour, the one who had it taking the old', () => {
    expect(nextColor([0, 1, 2], 0)).toEqual([1, 0, 2]);
    expect(nextColor([0, 1, 2], 2)).toEqual([0, 1, 3]);
    expect(nextColor([5, 1], 0)).toEqual([0, 1]);
    expect(addColor([0, 2])).toEqual([0, 2, 1]);
  });

  it.each([
    [[], 'Fresh dice, no grudges yet'],
    [[5, 8, 8], '8 is on a streak: twice in a row'],
    [[4, 7, 7, 7], '7 is on a streak: three in a row'],
    [[2, 2, 2, 2, 2], '2 is on a streak: 5 in a row'],
    [[6, 7], 'Seven! The robber is on the move'],
    [[8, 5, 9, 8, 5, 9, 8, 5, 9, 8, 5, 9], 'Has anyone seen a 6?'],
    [[2, 3, 2, 4], 'The dice are behaving'],
    [[2, 3, 2, 4, 2, 3, 2], '2 is running hot'],
    [[5, 9, 4], 'The dice are behaving'],
  ])('says of %j: %s', (rolls, line) => {
    expect(diceTalk(rolls).line).toBe(line);
  });

  it('names the number of the night, or none before a roll', () => {
    expect(topRoll([])).toBeNull();
    expect(topRoll([4, 9, 9])).toMatchObject({ roll: 9, count: 2 });
  });
});

describe("Catan's rules at their edges", () => {
  const spec = CATAN_CITIES_AND_KNIGHTS;

  it('allows the last settlement to become a city, and a city with no metropolis to come back', () => {
    const one = { hands: [{ settlements: 1, cities: 0, cards: 0 }], held: {} };
    expect(blocked(CATAN, one, 0, piece('cities'))).toBeNull();
    expect(canTakeBack(spec, newGame(spec, 3), 0, piece('cities', spec))).toBe(true);
  });

  it('moves only the piece itself where it takes the place of no other', () => {
    const game = step(newGame(CATAN, 1), 0, piece('cards'), 1);
    expect(game.hands).toStrictEqual([{ settlements: 2, cities: 0, cards: 1 }]);
  });

  it('has its own words for a streak of sevens', () => {
    expect(diceTalk([7, 7]).sub).toBe('The robber would like a sit-down.');
    expect(diceTalk([5, 5]).sub).toBe('Whoever settled there is being very normal about it.');
  });

  it('names the number furthest over its odds as running hot', () => {
    expect(diceTalk([7, 2, 7, 2, 7, 2, 7, 12])).toEqual({
      line: '2 is running hot',
      sub: 'Rolled 3 times. The odds say about 1.',
    });
    expect(diceTalk([7, 2, 7, 3, 7, 4, 7, 5, 7, 6, 7, 8, 9])).toEqual({
      line: '7 is running hot',
      sub: 'Rolled 6 times. The odds say about 2.',
    });
  });

  it('counts two over the odds as hot', () => {
    const left: Record<number, number> = { 2: 3, 3: 3, 4: 4, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 2 };
    const rolls: number[] = [];
    // One of each in turn, so no number comes twice running.
    while (rolls.length < 36) {
      for (const n of [7, 2, 3, 4, 5, 6, 8, 9, 10]) {
        if (left[n]! > 0) {
          rolls.push(n);
          left[n]!--;
        }
      }
    }
    expect(rolls.at(-1)).toBe(7);
    rolls.unshift(rolls.pop()!);
    expect(diceTalk(rolls).line).toBe('2 is running hot');
  });

  it('refuses a save with a hand, a name list or a seat count it could not have written', () => {
    const good = {
      names: ['A', 'B', 'C', 'D'],
      colors: [0, 1, 2, 3],
      game: newGame(CATAN, 4),
      rolls: [],
      started: false,
    };
    expect(readLiveSave(CATAN, good)).toEqual(good);
    const hands = (...first: unknown[]) => ({
      ...good,
      game: { hands: [...first, ...good.game.hands.slice(first.length)], held: {} },
    });
    for (const bad of [
      hands({ settlements: -1, cities: 0, cards: 0 }),
      hands({ settlements: 1.5, cities: 0, cards: 0 }),
      hands({ settlements: 2 }),
      hands(null),
      { ...good, names: 'abc' },
      { ...good, names: ['A', 'B'], colors: [0, 1], game: newGame(CATAN, 2) },
      { ...good, names: ['A', 'B', 'C', 'D', 'E'], colors: [0, 1, 2, 3, 4], game: newGame(CATAN, 5) },
    ])
      expect(readLiveSave(CATAN, bad)).toBeNull();
  });
});
