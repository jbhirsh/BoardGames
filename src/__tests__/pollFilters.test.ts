// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { initialFilterState } from '../data/initialFilterState';
import type { FilterState, SubGame } from '../data/types';
import { pollFilters, pollGame, pollSlug, type PollEntry } from '../utils/poll';
import { filterLabels, lockedState, narrowPoll } from '../utils/pollView';
import { deckLine } from '../utils/subgames';
import { tableOf } from '../utils/filterGames';
import { SHELF } from './helpers/collection';

// A poll's locked filters, a friend's game as a game, and a deck's line under filters (#291).

const state = (over: Partial<FilterState> = {}): FilterState => ({ ...initialFilterState, ...over });
const NONE = { players: 0, maxMins: 0, exactMins: 0, keywords: [] as string[], search: '' };

describe('the filters a new poll keeps', () => {
  it("takes the bar's players, time and keywords", () => {
    expect(pollFilters(state({ players: 6, duration: 30, keywords: new Set(['party']) }))).toEqual({
      ...NONE,
      players: 6,
      maxMins: 30,
      keywords: ['party'],
    });
  });

  it('reads players, time and keywords typed in the search, and keeps the other words', () => {
    expect(pollFilters(state({ search: 'party 6p 45 min wing', keywords: new Set(['party']) }))).toEqual({
      ...NONE,
      players: 6,
      exactMins: 45,
      keywords: ['party'],
      search: 'wing',
    });
  });

  it('is all zeros for no filter', () => {
    expect(pollFilters(state())).toEqual(NONE);
  });
});

describe("the poll page's filter state", () => {
  it('holds the stored filters', () => {
    const locked = lockedState({ ...NONE, players: 6, maxMins: 30, keywords: ['party', 'nonsense'] });
    expect(locked).toMatchObject({ players: 6, duration: 30, search: '' });
    expect([...locked.keywords]).toEqual(['party']);
  });

  it('keeps an exact time, and ignores a budget there is no pill for', () => {
    expect(tableOf(lockedState({ ...NONE, exactMins: 45 })).exactMins).toBe(45);
    expect(lockedState({ ...NONE, maxMins: 45 }).duration).toBe('all');
    expect(lockedState(null)).toMatchObject({ players: 0, duration: 'all', search: '' });
  });

  it('labels each filter', () => {
    const filters = { ...NONE, players: 6, maxMins: 60, exactMins: 20, keywords: ['party'], search: 'wing' };
    expect(filterLabels(filters)).toEqual(['6 players', 'Up to 1 hr', '20 min', 'Party', '"wing"']);
    expect(filterLabels(null)).toEqual([]);
    expect(filterLabels(NONE)).toEqual([]);
  });
});

describe("a friend's game on a poll", () => {
  const entry: PollEntry = {
    key: 'bgg:13',
    name: 'Catan',
    players: '3–4',
    dur: '1 hr',
    short: null,
    game: null,
    img: undefined,
    awards: [],
    addedBy: 'Sam',
  };

  it('is drawn from what BoardGameGeek gave, under an id a CSS name can hold', () => {
    expect(pollSlug(entry)).toBe('bgg-13');
    expect(pollGame(entry)).toMatchObject({ slug: 'bgg-13', min: 3, max: 4, short: 'Added by Sam', kw: [] });
  });

  it('copes with one number, none, and nobody named', () => {
    expect(pollGame({ ...entry, players: '2' })).toMatchObject({ min: 2, max: 2 });
    expect(pollGame({ ...entry, players: '', addedBy: '' })).toMatchObject({ min: 0, max: 0, short: '' });
  });

  it('is the shelf game itself where it is one', () => {
    expect(pollGame({ ...entry, game: SHELF[0] })).toBe(SHELF[0]);
  });
});

describe("a deck's line under filters", () => {
  const deck = SHELF.find((g) => g.slug === 'card-deck')?.subgames as SubGame[];
  const line = (over: Partial<Parameters<typeof deckLine>[1]>) =>
    deckLine(deck, { players: 0, duration: 'all', ...over });

  it('counts and names only the games that seat the table', () => {
    expect(line({ players: 6 })).toBe(
      'One standard deck, seven games for 6 players: Crazy Eights, Rummy, President and more.',
    );
  });

  it('says one of one, and a time', () => {
    expect(line({ players: 1 })).toBe('One standard deck, one game for 1 player: Klondike Solitaire.');
    expect(line({ duration: 15 })).toContain('games in 15 minutes or less:');
    expect(line({ exactMins: 45 })).toBe('One standard deck, one game in 45 minutes: Spades.');
  });

  it('leaves the written line when all or none fit, and for a game that is no deck', () => {
    expect(line({})).toBeNull();
    expect(line({ players: 20 })).toBeNull();
    expect(deckLine([], { players: 6, duration: 'all' })).toBeNull();
  });
});

describe("a viewer's own filters on a poll", () => {
  const added = pollGame({
    key: 'bgg:13',
    name: 'Zebra Catan',
    players: '3–4',
    dur: '1 hr',
    short: null,
    game: null,
    img: undefined,
    awards: [],
    addedBy: 'Sam',
  });
  const locked = lockedState({ ...NONE, players: 6 });
  const seats6 = SHELF.filter((g) => g.slug !== 'card-deck' && g.min <= 6 && g.max >= 6).slice(0, 3);
  const deck = SHELF.find((g) => g.slug === 'card-deck')!;
  // Last of the alphabet first, so a sort shows.
  const games = [added, ...[...seats6].reverse(), deck];
  const votes = state({ sort: 'votes', baseSort: 'votes' });

  it('narrows nothing until they choose, so a friend’s game for fewer stays', () => {
    expect(narrowPoll(games, votes, locked)).toEqual(games);
  });

  it('sorts by the votes as they stand, and ties keep the order given', () => {
    const three = games.slice(1, 4);
    const [x, y, z] = three;
    const counts = new Map([
      [z.slug, 2],
      [y.slug, 1],
    ]);
    expect(narrowPoll([...three, added], votes, locked, counts)).toEqual([z, y, x, added]);
    const fewest = state({ sort: 'votes-asc', baseSort: 'votes' });
    expect(narrowPoll([...three, added], fewest, locked, counts)).toEqual([x, added, y, z]);
  });

  it('narrows by their search, and keeps the poll’s order until they sort', () => {
    expect(narrowPoll(games, { ...votes, search: 'zebra' }, locked)).toEqual([added]);
    const sorted = narrowPoll(games, state({ sort: 'az', baseSort: 'az' }), locked).map((g) => g.name);
    expect(sorted).toEqual(games.map((g) => g.name).sort((a, b) => a.localeCompare(b)));
  });

  it('asks one game in a deck to suit both the poll’s table and their time', () => {
    // A quarter hour is only for games the deck has for fewer than six.
    const quick = narrowPoll([deck], { ...votes, duration: 15 }, locked);
    const fits = deck.subgames!.some((s) => s.mins <= 15 && s.min <= 6 && s.max >= 6);
    expect(quick).toEqual(fits ? [deck] : []);
    expect(narrowPoll([deck], { ...votes, duration: 15 }, lockedState(null))).toEqual([deck]);
  });
});
