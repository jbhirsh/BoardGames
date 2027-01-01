// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { TEAM_GAMES } from './helpers/padRules';
import { type TeamGameRules } from '../data/scoreCalculators';
import {
  bandFor,
  emptyTurn,
  freshSave,
  readTeamSave,
  savedTurn,
  sideNames,
  teamStanding,
  turnPoints,
} from '../utils/teamPad';

const taboo = TEAM_GAMES.taboo;
const poetry = TEAM_GAMES['poetry-for-neanderthals'];
const carols = TEAM_GAMES['caroling-charades'];

describe('what a turn is worth', () => {
  it("scores Taboo's guessed cards to the team and a squeak to the other team (p. 2)", () => {
    expect(turnPoints(taboo, false, [5, 2])).toEqual({ own: 5, other: 2 });
  });

  it("scores Poetry's words 1 and phrases 3, a caught or skipped card to the other team (pp. 1–2)", () => {
    expect(turnPoints(poetry, false, [4, 2, 1])).toEqual({ own: 10, other: 1 });
  });

  it("takes a point off a two-player Poet's turn for each skip, never to the other player", () => {
    expect(turnPoints(poetry, true, [4, 2, 3])).toEqual({ own: 7, other: 0 });
  });

  it('counts Caroling Charades by the card', () => {
    expect(turnPoints(carols, false, [6])).toEqual({ own: 6, other: 0 });
  });
});

describe('where a game stands', () => {
  it('starts on team 1 in round 1, with nothing over', () => {
    expect(teamStanding(taboo, false, 3, [])).toMatchObject({
      scores: [0, 0],
      turn: 0,
      round: 1,
      rounds: 3,
      over: false,
      winner: -1,
    });
  });

  it('hands the turn on, a squeak scoring for the other team', () => {
    const s = teamStanding(taboo, false, 3, [
      [5, 2],
      [4, 0],
    ]);
    expect(s.scores).toEqual([5 + 0, 2 + 4]);
    expect(s).toMatchObject({ turn: 0, round: 2, over: false });
  });

  it('ends after equal turns with the most points winning', () => {
    const log = [
      [5, 0],
      [4, 0],
      [6, 1],
      [3, 0],
      [5, 0],
      [2, 0],
    ];
    const s = teamStanding(taboo, false, 3, log);
    expect(s.scores).toEqual([16 + 0, 9 + 1]);
    expect(s).toMatchObject({ over: true, winner: 0, total: 16 });
  });

  it('does not end between teams on the last round', () => {
    expect(teamStanding(taboo, false, 1, [[5, 0]]).over).toBe(false);
  });

  it('plays a tie on with one more turn each', () => {
    const tied = [
      [3, 0],
      [3, 0],
    ];
    const s = teamStanding(taboo, false, 1, tied);
    expect(s).toMatchObject({ over: false, round: 2, rounds: 2, winner: -1 });
    expect(teamStanding(taboo, false, 1, [...tied, [4, 0], [2, 0]])).toMatchObject({ over: true, winner: 0 });
  });

  it('adds both two-player turns onto one slate and ends after each has been Poet', () => {
    const log = [
      [5, 2, 0],
      [4, 1, 1],
      [3, 0, 0],
      [2, 1, 2],
    ];
    const s = teamStanding(poetry, true, 2, log);
    expect(s.scores).toEqual([5 + 6 + 3, 4 + 3 - 1 + 2 + 3 - 2]);
    expect(s).toMatchObject({ over: true, winner: -1, total: 14 + 9 });
    expect(teamStanding(poetry, true, 2, log.slice(0, 3)).over).toBe(false);
  });
});

describe("Poetry's ratings (p. 2)", () => {
  const bands = poetry.bands!;
  it.each([
    [0, 'This Team Bad'],
    [10, 'This Team Bad'],
    [11, 'Team Is So-So At Make Words'],
    [20, 'Team Is So-So At Make Words'],
    [30, 'Team Is So-So At Make Words'],
    [31, 'Team Have Much Big Brain'],
    [49, 'Team Have Much Big Brain'],
    [50, 'A Stunning Evolutionary Exemplar'],
    [120, 'A Stunning Evolutionary Exemplar'],
  ])('rates %i as %s', (total, name) => {
    expect(bandFor(bands, total)).toBe(name);
  });

  it('rates a negative total as the lowest', () => {
    expect(bandFor(bands, -4)).toBe('This Team Bad');
  });
});

describe('a saved game', () => {
  it('reads back what a fresh game writes', () => {
    const save = freshSave(taboo);
    expect(readTeamSave(taboo, JSON.parse(JSON.stringify(save)))).toEqual(save);
  });

  it.each([
    ['not an object', 'x'],
    ['a turn of the wrong size', { ...freshSave(taboo), log: [[1]] }],
    ['a negative count', { ...freshSave(taboo), draft: [-1, 0] }],
    ['no turns each', { ...freshSave(taboo), turns: 0 }],
    ['two players at a game with one team', { ...freshSave(taboo), two: true }],
    ['a name that is not text', { ...freshSave(taboo), names: [1, 2] }],
    ['only one name', { ...freshSave(taboo), names: ['A'] }],
    ['a second name that is not text', { ...freshSave(taboo), names: ['A', 2] }],
    ['a first name that is not text', { ...freshSave(taboo), names: [1, 'B'] }],
    ['a two-players flag that is not a boolean', { ...freshSave(taboo), two: 0 }],
    ['turns that are not a number', { ...freshSave(taboo), turns: '3' }],
    ['a fractional number of turns', { ...freshSave(taboo), turns: 1.5 }],
    ['more turns than the pad allows', { ...freshSave(taboo), turns: 10 }],
    ['a count over the cap', { ...freshSave(taboo), draft: [100, 0] }],
    ['a fractional count', { ...freshSave(taboo), draft: [0.5, 0] }],
    ['a count that is not a number', { ...freshSave(taboo), draft: ['1', 0] }],
    ['a log that is not a list', { ...freshSave(taboo), log: 'x' }],
    ['a draft of the wrong size', { ...freshSave(taboo), draft: [0] }],
  ])('refuses %s', (_, v) => {
    expect(readTeamSave(taboo, v)).toBeNull();
  });

  it('keeps the largest count and the most turns the pad allows', () => {
    const save = { ...freshSave(taboo), turns: 9, draft: [99, 0], log: [[99, 99]] };
    expect(readTeamSave(taboo, save)).toEqual(save);
  });

  it('ends a game for the team that is ahead, whichever it is', () => {
    expect(
      teamStanding(taboo, false, 1, [
        [1, 0],
        [3, 0],
      ]),
    ).toMatchObject({ over: true, winner: 1 });
  });

  it("reads Poetry's two-player turns, three kinds like the teams'", () => {
    const save = { ...freshSave(poetry), two: true, draft: emptyTurn(poetry, true) };
    expect(readTeamSave(poetry, save)).toEqual(save);
  });
});

describe('with rules of its own', () => {
  const custom: TeamGameRules = {
    name: 'Custom',
    unit: 'points',
    seconds: 30,
    turns: 2,
    turnsLabel: 'Turns',
    kinds: [
      { id: 'a', label: 'A', note: '', points: 1, to: 'self' },
      { id: 'b', label: 'B', note: '', points: 2, to: 'other' },
    ],
    rules: [],
    twoPlayer: {
      turnsLabel: 'Turns as Poet',
      rules: [],
      kinds: [
        { id: 'a', label: 'A', note: '', points: 1, to: 'self' },
        { id: 'b', label: 'B', note: '', points: 2, to: 'other' },
        { id: 'c', label: 'C', note: '', points: 1, to: 'minus' },
      ],
    },
  };

  it('multiplies what goes to the other team by what each is worth', () => {
    expect(turnPoints(custom, false, [0, 3])).toEqual({ own: 0, other: 6 });
  });

  it('gives a team game the other team its points, and a two-player slate none', () => {
    expect(teamStanding(custom, false, 2, [[1, 3]]).scores).toEqual([1, 6]);
    expect(teamStanding(custom, true, 2, [[1, 3, 0]]).scores).toEqual([1, 0]);
  });

  it('starts a fresh game with a turn as long as the team kinds, not the two-player ones', () => {
    expect(freshSave(custom).draft).toEqual([0, 0]);
    expect(freshSave(custom).two).toBe(false);
  });
});

describe('a saved game with names that are not a pair of strings in an array', () => {
  it('refuses a list of names that is not exactly two', () => {
    expect(readTeamSave(taboo, { ...freshSave(taboo), names: ['a', 'b', 'c'] })).toBeNull();
    expect(readTeamSave(taboo, { ...freshSave(taboo), names: ['a'] })).toBeNull();
  });

  it('refuses names that are a two-letter string', () => {
    const fresh = { ...freshSave(taboo), names: 'ab' };
    expect(readTeamSave(taboo, fresh)).toBeNull();
  });
});

describe('a game played to a target', () => {
  // Wavelength: first to 10, the second team starting a point ahead.
  const wave: TeamGameRules = { ...taboo, target: 10, secondStart: 1 };
  const turn = (own: number): number[] => [own, 0];

  it('starts the second team on its head start, with no number of rounds', () => {
    expect(teamStanding(wave, false, 3, [])).toMatchObject({ scores: [0, 1], rounds: null, tieBreak: false });
    expect(teamStanding(wave, true, 3, []).scores).toEqual([0, 0]);
  });

  it('ends on the turn that reaches the target, however many turns that took', () => {
    const log = [turn(4), turn(2), turn(4), turn(2)];
    expect(teamStanding(wave, false, 3, log)).toMatchObject({ over: false });
    expect(teamStanding(wave, false, 3, [...log, turn(2)])).toMatchObject({ scores: [10, 5], over: true, winner: 0 });
  });

  it('gives a turn each to teams level at or past the target, until one is ahead', () => {
    const level = [turn(5), turn(4), turn(4), turn(4), turn(1), turn(1)];
    expect(teamStanding(wave, false, 3, level)).toMatchObject({ scores: [10, 10], over: false, tieBreak: true });
    expect(teamStanding(wave, false, 3, [...level, turn(3)])).toMatchObject({ over: false });
    expect(teamStanding(wave, false, 3, [...level, turn(3), turn(0)])).toMatchObject({ over: true, winner: 0 });
  });
});

describe('when a game to a target can end', () => {
  const wave: TeamGameRules = { ...taboo, target: 10, secondStart: 1 };
  const turn = (own: number): number[] => [own, 0];

  it('ignores a tie below the target', () => {
    const log = [turn(3), turn(2), turn(7)];
    expect(teamStanding(wave, false, 3, log)).toMatchObject({ scores: [10, 3], over: true, tieBreak: false });
  });

  it('counts the tie-break from the first time they stood level at the target', () => {
    const level = [turn(5), turn(4), turn(5), turn(5)];
    expect(teamStanding(wave, false, 3, level).scores).toEqual([10, 10]);
    expect(teamStanding(wave, false, 3, [...level, turn(0), turn(3)])).toMatchObject({ over: true, winner: 1 });
  });

  it('is no tie-break however long the game runs without a tie', () => {
    const log = Array.from({ length: 8 }, () => turn(0));
    expect(teamStanding(wave, false, 3, log)).toMatchObject({ round: 5, tieBreak: false, over: false });
  });
});

describe('the turn a saved game is on', () => {
  const rules = TEAM_GAMES.taboo;
  const save = freshSave(rules);

  it('is the next side’s, under the typed names or the numbered ones', () => {
    expect(savedTurn(rules, { ...save, log: [save.draft], names: ['', 'Hawks'] })).toEqual({
      team: 2,
      names: ['Team 1', 'Hawks'],
    });
    expect(sideNames({ two: true, names: [' ', ''] })).toEqual(['Player 1', 'Player 2']);
  });

  it('is nobody’s once the game is over', () => {
    const log = Array.from({ length: 2 * rules.turns }, (_, i) =>
      i === 0 ? save.draft.map((_, k) => (k === 0 ? 1 : 0)) : save.draft,
    );
    expect(savedTurn({ ...rules, target: undefined }, { ...save, log })).toBeNull();
  });
});

describe('a game played in rounds (Monikers)', () => {
  const monikers: TeamGameRules = {
    name: 'Monikers',
    unit: 'cards',
    seconds: 60,
    turns: 3,
    turnsLabel: 'Turns each',
    kinds: [{ id: 'k1', label: 'Card guessed', note: '', points: 1, to: 'self' }],
    rules: [],
    phases: ['Say anything', 'One word', 'Charades'],
  };
  const turns = [[5], [4], [6], [3], [2], [1], [4], [2]];

  it('goes on past the card’s turns each until its three rounds are done', () => {
    expect(teamStanding(monikers, false, 3, turns)).toMatchObject({ over: false, round: 1, rounds: 3, turn: 0 });
    expect(teamStanding(monikers, false, 3, turns, 2)).toMatchObject({ over: false, round: 3, tieBreak: false });
    expect(teamStanding(monikers, false, 3, turns, 3)).toMatchObject({ over: true, winner: 0, scores: [17, 10] });
  });

  it('plays a fourth round when the third leaves the teams level', () => {
    expect(teamStanding(monikers, false, 3, [[2], [2]], 3)).toMatchObject({ over: false, round: 4, tieBreak: true });
  });

  it('reads back the rounds it saved, and drops ends that cannot be', () => {
    const save = { names: ['', ''], two: false, turns: 3, log: [[5], [4]], draft: [0] };
    expect(readTeamSave(monikers, { ...save, ends: [1, 2] })).toMatchObject({ ends: [1, 2] });
    for (const ends of [[2, 1], [3], [0], ['1'], [1.5], 'no', 5])
      expect(readTeamSave(monikers, { ...save, ends })).not.toHaveProperty('ends');
    expect(savedTurn(monikers, { ...save, names: ['', ''], ends: [2] })).toMatchObject({ team: 1 });
  });
});
