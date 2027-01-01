// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { allBallots, leaders, orderKeys, pollEntries, toggled, votersByKey } from '../utils/poll';
import type { PollData } from '../client/pollApi';
import { SHELF } from './helpers/collection';

const [first, second, third] = SHELF;

const poll = (over: Partial<PollData> = {}): PollData => ({
  id: '0123456789abcdef',
  title: 'Game night',
  games: [first.slug, second.slug],
  addedGames: [],
  closesAt: 1,
  ballots: [],
  mine: null,
  filters: null,
  masked: false,
  ...over,
});

describe('pollEntries', () => {
  it("lists the owner's games in their order, as the shelf has them", () => {
    const entries = pollEntries(poll({ games: [second.slug, first.slug] }), SHELF);
    expect(entries.map((e) => e.key)).toEqual([second.slug, first.slug]);
    expect(entries[0]).toMatchObject({ name: second.name, players: second.players, addedBy: null });
  });

  it('drops a game the collection no longer has', () => {
    expect(pollEntries(poll({ games: ['gone', first.slug] }), SHELF).map((e) => e.key)).toEqual([first.slug]);
  });

  it('adds a friend’s game after them, with its awards, and who added it', () => {
    const added = {
      key: 'bgg:266192',
      name: 'Wingspan',
      players: '1–5',
      dur: '1 hr 10 min',
      img: null,
      addedBy: 'Dana',
      awards: [
        { name: 'KdJ', year: 2019, result: 'Winner' },
        { name: 'Other', year: null, result: 'Nominee' },
      ],
    };
    const entries = pollEntries(poll({ addedGames: [added] }), SHELF);
    expect(entries.at(-1)).toMatchObject({
      key: 'bgg:266192',
      name: 'Wingspan',
      addedBy: 'Dana',
      short: null,
      img: undefined,
    });
    expect(entries.at(-1)?.awards).toEqual([
      { name: 'KdJ', year: 2019, result: 'Winner' },
      { name: 'Other', result: 'Nominee' },
    ]);
  });

  it('shows a shelf game added by a friend as the shelf has it, once, and drops an added slug the shelf no longer has', () => {
    const slug = (key: string) => ({ key, name: 'X', players: '2', dur: '', img: null, addedBy: 'Dana', awards: [] });
    const entries = pollEntries(poll({ addedGames: [slug(first.slug), slug(third.slug), slug('gone')] }), SHELF);
    expect(entries.map((e) => e.key)).toEqual([first.slug, second.slug, third.slug]);
    expect(entries.find((e) => e.key === third.slug)?.addedBy).toBeNull();
  });
});

describe('a shelf game as an entry', () => {
  it('carries its one line, or none when it has none', () => {
    const withLine = { ...first, short: 'A line.' };
    const without = { ...second, short: '' };
    const entries = pollEntries(poll({ games: [first.slug, second.slug] }), [withLine, without]);
    expect(entries.map((e) => e.short)).toEqual(['A line.', null]);
  });

  it('carries its awards, an empty list when it has none', () => {
    const award = { name: 'KdJ', year: 2019, result: 'Winner' };
    const bare: Partial<typeof first> = { ...first };
    delete bare.awards;
    const entries = pollEntries(poll({ games: [first.slug, second.slug] }), [
      { ...first, awards: [award] },
      { ...bare, slug: second.slug } as typeof second,
    ]);
    expect(entries.map((e) => e.awards)).toStrictEqual([[award], []]);
  });
});

describe('who voted', () => {
  const ballots = [
    { name: 'Sam', picks: [first.slug, second.slug], alias: null },
    { name: 'Dana', picks: [first.slug], alias: null },
  ];

  it('puts the caller among the others', () => {
    expect(allBallots(poll({ ballots: [ballots[0]] }), ballots[1])).toEqual([ballots[0], ballots[1]]);
    expect(allBallots(poll({ ballots }), null)).toEqual(ballots);
  });

  it('leaves the caller out when they have ticked nothing', () => {
    expect(allBallots(poll({ ballots }), { name: 'Max', picks: [], alias: null })).toEqual(ballots);
  });

  it('shows a character where there is one, and Anonymous for a blank name without one', () => {
    const voters = votersByKey([
      { name: '', picks: [first.slug], alias: 'Mr. Green' },
      { name: 'Sam', picks: [first.slug], alias: 'Mrs. White' },
      { name: '', picks: [first.slug] },
    ]);
    expect(voters.get(first.slug)).toEqual(['Mr. Green', 'Mrs. White', 'Anonymous']);
  });

  it('lists who ticked each game', () => {
    const voters = votersByKey(ballots);
    expect(voters.get(first.slug)).toEqual(['Sam', 'Dana']);
    expect(voters.get(second.slug)).toEqual(['Sam']);
    expect(voters.get('none')).toBeUndefined();
  });

  it('orders the most voted first, equals in their own order, and names the leader or a tie', () => {
    const entries = pollEntries(poll({ games: [second.slug, first.slug, third.slug] }), SHELF);
    const voters = votersByKey(ballots);
    expect(orderKeys(entries, voters)).toEqual([first.slug, second.slug, third.slug]);
    expect(leaders(entries, voters)).toEqual({ names: [first.name], votes: 2 });
    const tied = votersByKey([{ name: 'Sam', picks: [first.slug, second.slug], alias: null }]);
    expect(leaders(entries, tied)).toEqual({ names: [second.name, first.name], votes: 1 });
    expect(leaders(entries, new Map())).toEqual({ names: [], votes: 0 });
  });
});

describe('orderKeys among many equals', () => {
  it('keeps games with the same votes in their own order', () => {
    const entries = pollEntries(poll({ games: SHELF.slice(0, 6).map((g) => g.slug) }), SHELF);
    const keys = entries.map((e) => e.key);
    const voters = votersByKey([
      { name: 'Sam', picks: [keys[4], keys[1]] },
      { name: 'Dana', picks: [keys[4]] },
    ]);
    expect(orderKeys(entries, voters)).toEqual([keys[4], keys[1], keys[0], keys[2], keys[3], keys[5]]);
  });
});

describe('toggled', () => {
  it('ticks and unticks', () => {
    expect(toggled(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggled(['a', 'b'], 'a')).toEqual(['b']);
  });
});
