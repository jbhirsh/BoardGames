import { describe, it, expect } from 'vitest';
import { parseSearch, withoutChip } from '../utils/searchQuery';
import { filterGames, tableOf } from '../utils/filterGames';
import { initialFilterState } from '../data/initialFilterState';
import { testGames } from './testData';
import type { FilterState } from '../data/types';

const state = (search: string, rest: Partial<FilterState> = {}): FilterState => ({
  ...initialFilterState,
  ...rest,
  search,
});
const names = (search: string, rest: Partial<FilterState> = {}) =>
  filterGames(testGames, state(search, rest)).map((g) => g.name);

describe('parseSearch', () => {
  it('reads a keyword by its label, whatever the case, and keeps it out of the phrases', () => {
    expect(parseSearch('Party')).toMatchObject({ keywords: ['party'], phrases: [] });
    expect(parseSearch('hidden roles').keywords).toEqual(['hidden-roles']);
    expect(parseSearch('Quick').chips).toEqual([{ kind: 'keyword', label: 'Quick' }]);
  });

  it('reads a player count from a number and "player", "p", or "for"', () => {
    for (const q of ['4 players', '4 player', '4p', '4 p', 'for 4', 'for 4 players']) {
      expect(parseSearch(q).players, q).toBe(4);
    }
    expect(parseSearch('4 players').chips).toEqual([{ kind: 'players', label: '4 players' }]);
    expect(parseSearch('1 player').chips[0].label).toBe('1 player');
  });

  it('reads an exact time from minutes or hours', () => {
    for (const q of ['60 min', '60 mins', '60 minutes', '60min', '60m', '1 hour', '1hr', 'for 60 min']) {
      expect(parseSearch(q).mins, q).toBe(60);
    }
    expect(parseSearch('2 hours').mins).toBe(120);
  });

  it('never reads a lone number, so titles with numbers still search', () => {
    expect(parseSearch('7 wonders')).toMatchObject({ players: 0, mins: 0, phrases: ['7 wonders'], chips: [] });
    expect(parseSearch('5').phrases).toEqual(['5']);
    expect(parseSearch('0 players').players).toBe(0);
    expect(parseSearch('150 players').players).toBe(0);
  });

  it('splits the words between the parts into phrases and lists chips in the order typed', () => {
    const p = parseSearch('catan party 4 players dominion 30 min');
    expect(p.phrases).toEqual(['catan', 'dominion']);
    expect(p.chips.map((c) => c.label)).toEqual(['Party', '4 players', '30 min']);
  });
});

describe('parseSearch edges', () => {
  it('ends the words before a count and unit as a phrase of their own', () => {
    expect(parseSearch('catan 4 players dominion')).toMatchObject({ phrases: ['catan', 'dominion'], players: 4 });
    expect(parseSearch('catan 30 min dominion')).toMatchObject({ phrases: ['catan', 'dominion'], mins: 30 });
    expect(parseSearch('catan for 4 dominion')).toMatchObject({ phrases: ['catan', 'dominion'], players: 4 });
    expect(parseSearch('catan party dominion')).toMatchObject({ phrases: ['catan', 'dominion'] });
  });

  it('sets only the part a unit names', () => {
    expect(parseSearch('4 players').mins).toBe(0);
    expect(parseSearch('30 min').players).toBe(0);
    expect(parseSearch('for 4').mins).toBe(0);
  });

  it('reads "for" and a bare count as a player count from 1 to the most a pad seats', () => {
    expect(parseSearch('for 1')).toMatchObject({ players: 1, chips: [{ kind: 'players', label: '1 player' }] });
    expect(parseSearch('for 4').chips).toEqual([{ kind: 'players', label: '4 players' }]);
    expect(parseSearch('for 99')).toMatchObject({ players: 99, chips: [{ kind: 'players', label: '99 players' }] });
    for (const q of ['for 0', 'for 100']) {
      expect(parseSearch(q), q).toMatchObject({ players: 0, phrases: [q], chips: [] });
    }
  });

  it('lists a keyword typed twice once, with a chip for each', () => {
    const p = parseSearch('party party');
    expect(p.keywords).toEqual(['party']);
    expect(p.chips).toHaveLength(2);
  });
});

describe('searching by what the parser understood', () => {
  it('finds games by keyword', () => {
    expect(names('family')).toEqual(['Quick Game']);
    expect(names('classic strategy')).toEqual(['Medium Game']);
  });

  it('also finds a game that says the keyword word, without carrying the keyword', () => {
    // Quick Game's description says "fast-paced" and its name "Quick", but it has no quick-play keyword.
    expect(names('quick')).toEqual(['Quick Game']);
    expect(names('classic')).toEqual(['Medium Game']);
    expect(names('cooperative')).toEqual(['Long Game']);
  });

  it('finds games whose players range includes the count', () => {
    expect(names('5 players').sort()).toEqual(['Long Game', 'Medium Game']);
    expect(names('for 2')).toEqual(['Long Game', 'Quick Game']);
  });

  it('finds games of exactly that many minutes', () => {
    expect(names('45 min')).toEqual(['Medium Game']);
    expect(names('30 min')).toEqual([]);
    expect(names('2 hours')).toEqual(['Long Game']);
  });

  it('needs every part to match, and still searches the words left', () => {
    expect(names('family 4 players')).toEqual(['Quick Game']);
    expect(names('family 5 players')).toEqual([]);
    expect(names('fast 10 min')).toEqual(['Quick Game']);
  });

  it('stands in for the players and time pills while it is in the search', () => {
    expect(names('45 min', { duration: 15 })).toEqual(['Medium Game']);
    expect(names('5 players', { players: 2 }).sort()).toEqual(['Long Game', 'Medium Game']);
    expect(tableOf(state('', { players: 2, duration: 30 }))).toEqual({
      players: 2,
      duration: 30,
      exactMins: undefined,
    });
    expect(tableOf(state('3 players 60 min', { players: 2, duration: 30 }))).toEqual({
      players: 3,
      duration: 'all',
      exactMins: 60,
    });
  });
});

describe('withoutChip', () => {
  it.each([
    ['azul for 4 players', 'players', 'azul'],
    ['4 players 60 min', 'players', '60 min'],
    ['4 players 60 min', 'time', '4 players'],
    ['4p party 5p', 'players', 'party'],
    ['for 4 Azul', 'players', 'Azul'],
    ['7 wonders 1 hour', 'time', '7 wonders'],
    ['party  bluffing', 'players', 'party bluffing'],
    ['', 'time', ''],
  ] as const)('%s, %s: %s', (text, kind, left) => {
    expect(withoutChip(text, kind)).toBe(left);
  });
});
