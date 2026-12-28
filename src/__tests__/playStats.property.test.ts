// @vitest-environment node
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { monthsBetween, type ShownPlay } from '../utils/playLog';
import { monthAfter, sortShelf, standings, type ShelfGame, type ShelfSort } from '../utils/playStats';
import { mediumGame } from './testData';

const day = fc
  .date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2030-12-31T00:00:00Z'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));
const name = fc.constantFrom('a', 'b', 'c', 'd', 'e');
const play = fc.record({
  id: fc.uuid(),
  createdAt: fc.integer({ min: 0 }),
  gameId: fc.constantFrom('azul', 'catan', 'pandemic'),
  part: fc.constant(''),
  playedOn: day,
  players: fc.uniqueArray(fc.record({ name, score: fc.option(fc.integer()), won: fc.boolean() }), {
    selector: (p) => p.name,
    maxLength: 5,
  }),
});
const shelf = fc.uniqueArray(
  fc
    .record({ slug: fc.string({ minLength: 1 }), last: fc.option(day) })
    .map(({ slug, last }): ShelfGame => ({ game: { ...mediumGame, slug, name: slug }, last, months: null, dust: 0 })),
  { selector: (s) => s.game.slug, maxLength: 8 },
);
const sort = fc.constantFrom<ShelfSort>('dusty', 'fresh', 'az');

describe('the play stats, for any plays', () => {
  it('counts no more wins for a player than plays', () => {
    fc.assert(
      fc.property(fc.array(play, { maxLength: 12 }), (plays: ShownPlay[]) => {
        for (const p of standings(plays)) expect(p.wins).toBeLessThanOrEqual(p.played);
      }),
    );
  });

  it('keeps every game on the shelf, however it is sorted', () => {
    fc.assert(
      fc.property(shelf, sort, (games, by) => {
        const sorted = sortShelf(games, by);
        expect(sorted.map((s) => s.game.slug).sort()).toEqual(games.map((s) => s.game.slug).sort());
      }),
    );
  });

  it('opens the shelf on the first day a month has passed, and not before', () => {
    fc.assert(
      fc.property(day, (from) => {
        const opens = monthAfter(from);
        const eve = new Date(Date.parse(opens) - 86_400_000).toISOString().slice(0, 10);
        expect(monthsBetween(from, opens)).toBe(1);
        expect(monthsBetween(from, eve)).toBe(0);
      }),
      { examples: [['2027-01-31'], ['2028-01-30'], ['2027-03-31']] },
    );
  });
});
