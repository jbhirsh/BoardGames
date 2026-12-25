// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { leaders, orderKeys, toggled, votersByKey, type PollEntry } from '../utils/poll';

// A poll's counts and order (src/utils/poll.ts) over any ballots.

const keys = ['a', 'b', 'c', 'd', 'e'];
const entry = (key: string): PollEntry => ({
  key,
  name: key,
  players: '2',
  dur: '',
  short: null,
  game: null,
  img: undefined,
  awards: [],
  addedBy: null,
});
const entries = keys.map(entry);
const ballots = fc.array(
  fc.record({ name: fc.constantFrom('Sam', 'Dana', 'Alex', 'Priya'), picks: fc.uniqueArray(fc.constantFrom(...keys)) }),
  { maxLength: 30 },
);

describe('votersByKey, orderKeys and leaders, for any ballots', () => {
  it('count one voter per tick, so the counts add up to the ticks', async () => {
    await fc.assert(
      fc.property(ballots, (bs) => {
        const voters = votersByKey(bs);
        const total = [...voters.values()].reduce((n, v) => n + v.length, 0);
        expect(total).toBe(bs.reduce((n, b) => n + b.picks.length, 0));
      }),
    );
  });

  it('order every game once, the most voted first', async () => {
    await fc.assert(
      fc.property(ballots, (bs) => {
        const voters = votersByKey(bs);
        const order = orderKeys(entries, voters);
        expect([...order].sort()).toEqual([...keys].sort());
        const counts = order.map((k) => voters.get(k)?.length ?? 0);
        expect(counts).toEqual([...counts].sort((a, b) => b - a));
      }),
    );
  });

  it('name only games with the top count, and none when nobody voted', async () => {
    await fc.assert(
      fc.property(ballots, (bs) => {
        const voters = votersByKey(bs);
        const { names, votes } = leaders(entries, voters);
        for (const name of names) expect(voters.get(name)?.length ?? 0).toBe(votes);
        expect(names.length === 0).toBe(votes === 0);
        expect(votes).toBe(Math.max(0, ...keys.map((k) => voters.get(k)?.length ?? 0)));
      }),
    );
  });
});

describe('toggled', () => {
  it('twice gives back the picks, and never lists a game twice', async () => {
    await fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom(...keys)), fc.constantFrom(...keys), (picks, key) => {
        const once = toggled(picks, key);
        expect(new Set(once).size).toBe(once.length);
        expect([...toggled(once, key)].sort()).toEqual([...picks].sort());
      }),
    );
  });
});
