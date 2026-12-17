// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { namesGame, fittingSubgames, listedSubgames, shownKind, subgameNoun, subgameTitle } from '../utils/subgames';
import { isDeck } from '../utils/filterGames';
import { initialFilterState } from '../data/initialFilterState';
import { addonGame, presidentSub, speedSub } from './testData';
import type { FilterState } from '../data/types';

const state = (over: Partial<FilterState> = {}): FilterState => ({ ...initialFilterState, ...over });
const deck = [speedSub, presidentSub];
const addons = addonGame.subgames!;

describe('isDeck', () => {
  it('is a deck only when every game inside is a card game', () => {
    expect(isDeck(deck)).toBe(true);
    expect(isDeck([...deck, ...addons])).toBe(false);
    expect(isDeck([])).toBe(false);
    expect(isDeck()).toBe(false);
  });
});

describe('subgameNoun and subgameTitle', () => {
  const extension = { ...addons[0], slug: 'more-seats', name: 'More Seats', kind: 'extension' as const };
  const version = { ...addons[0], slug: 'europe', name: 'Europe', kind: 'version' as const };

  it("names a deck's games as games, singular for one", () => {
    expect(subgameNoun(deck, 2)).toBe('games');
    expect(subgameNoun(deck, 1)).toBe('game');
    expect(subgameTitle(deck)).toBe('Games in this deck');
  });

  it('names games of one kind by that kind', () => {
    expect(subgameNoun(addons, 1)).toBe('expansion');
    expect(subgameNoun(addons, 3)).toBe('expansions');
    expect(subgameTitle(addons)).toBe('Expansions');
    expect(subgameNoun([version, version], 2)).toBe('versions');
    expect(subgameTitle([version])).toBe('Versions');
  });

  it('leaves an extension out: it is part of the game, not an add-on', () => {
    expect(subgameNoun([extension, ...addons], 1)).toBe('expansion');
    expect(subgameTitle([extension, ...addons])).toBe('Expansions');
    expect(listedSubgames([extension, version, ...addons])).toEqual([version, ...addons]);
    expect(fittingSubgames([extension], state())).toEqual([]);
  });

  it('names a mix of kinds as add-ons', () => {
    expect(subgameNoun([version, ...addons], 1)).toBe('add-on');
    expect(subgameTitle([version, ...addons])).toBe('Add-ons');
    expect(subgameNoun([], 0)).toBe('add-ons');
  });
});

describe('shownKind', () => {
  it('tags add-ons by kind, but not card games or names that already say it', () => {
    expect(shownKind('Cities & Knights', 'expansion')).toBe('expansion');
    expect(shownKind('Big Box', 'extension')).toBe('extension');
    expect(shownKind('5–6 Player Extension', 'extension')).toBeNull();
    expect(shownKind('The Expansion Pack', 'expansion')).toBeNull();
    expect(shownKind('Euchre', 'card-game')).toBeNull();
    expect(shownKind('Europe', 'version')).toBe('version');
  });
});

describe('fittingSubgames', () => {
  it('keeps every game, in order, with no players or time chosen', () => {
    expect(fittingSubgames(deck, state({ search: 'x' }))).toEqual([speedSub, presidentSub]);
  });

  it('keeps only the games that fit the players and time', () => {
    expect(fittingSubgames(deck, state({ players: 5 }))).toEqual([presidentSub]);
    expect(fittingSubgames(deck, state({ duration: 15 }))).toEqual([speedSub]);
    // A budget keeps the quicker games too.
    expect(fittingSubgames(deck, state({ duration: 30 }))).toEqual([speedSub, presidentSub]);
    expect(fittingSubgames(deck, state({ players: 9 }))).toEqual([]);
  });
});

describe('namesGame', () => {
  it('is true where a version leads with its game at a word edge, else false', () => {
    expect(namesGame('7 Wonders Duel', '7 Wonders')).toBe(true);
    expect(namesGame('Pandemic: Legacy', 'Pandemic')).toBe(true);
    expect(namesGame('Catan', 'Catan')).toBe(true);
    expect(namesGame('Catan Junior', 'Cat')).toBe(false);
    expect(namesGame('Cities & Knights', 'Catan')).toBe(false);
  });
});
