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

describe('who voted', () => {
  const ballots = [
    { name: 'Sam', picks: [first.slug, second.slug] },
    { name: 'Dana', picks: [first.slug] },
  ];

  it('puts the caller among the others', () => {
    expect(allBallots(poll({ ballots: [ballots[0]] }), ballots[1])).toEqual([ballots[0], ballots[1]]);
    expect(allBallots(poll({ ballots }), null)).toEqual(ballots);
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
    const tied = votersByKey([{ name: 'Sam', picks: [first.slug, second.slug] }]);
    expect(leaders(entries, tied)).toEqual({ names: [second.name, first.name], votes: 1 });
    expect(leaders(entries, new Map())).toEqual({ names: [], votes: 0 });
  });
});

describe('toggled', () => {
  it('ticks and unticks', () => {
    expect(toggled(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggled(['a', 'b'], 'a')).toEqual(['b']);
  });
});
