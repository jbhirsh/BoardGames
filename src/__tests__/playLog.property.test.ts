// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { byMonth, lastPlayed, withPending, type ShownPlay } from '../utils/playLog';
import { idOf, type QueueItem } from '../utils/playQueue';

const day = fc
  .date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2030-12-31T00:00:00Z'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));
const id = fc.constantFrom('a', 'b', 'c', 'd', 'e');
const players = fc.array(
  fc.record({ name: fc.string({ minLength: 1, maxLength: 24 }), score: fc.option(fc.integer()), won: fc.boolean() }),
  { maxLength: 5 },
);
const play = fc.record({
  id,
  gameId: fc.constantFrom('azul', 'catan'),
  part: fc.constant(''),
  playedOn: day,
  players,
});
const served = fc.uniqueArray(
  fc
    .record({ play, createdAt: fc.integer({ min: 0 }) })
    .map(({ play: p, createdAt }): ShownPlay => ({ ...p, createdAt })),
  { selector: (p) => p.id, maxLength: 5 },
);
const item: fc.Arbitrary<QueueItem> = fc.oneof(
  play.map((p) => ({ kind: 'log' as const, play: p })),
  play.map((p) => ({ kind: 'edit' as const, play: p })),
  id.map((i) => ({ kind: 'delete' as const, id: i })),
);

describe('withPending, for any plays and queue', () => {
  it('lists each play once, newest day first, and none waiting to be deleted', () => {
    fc.assert(
      // The queue holds one item a play (utils/playQueue.ts folds the rest into it).
      fc.property(served, fc.uniqueArray(item, { selector: idOf, maxLength: 5 }), (plays, pending) => {
        const shown = withPending(plays, pending);
        const ids = shown.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (let i = 1; i < shown.length; i++) expect(shown[i - 1].playedOn >= shown[i].playedOn).toBe(true);
        for (const p of plays) {
          const waiting = pending.find((q) => idOf(q) === p.id);
          expect(ids.includes(p.id)).toBe(waiting?.kind !== 'delete');
        }
      }),
    );
  });

  it('groups by month without losing or reordering a play', () => {
    fc.assert(
      fc.property(served, day, (plays, today) => {
        const shown = withPending(plays, []);
        expect(byMonth(shown, today).flatMap((m) => m.plays)).toEqual(shown);
      }),
    );
  });

  it('says when any day was last played without throwing', () => {
    fc.assert(
      fc.property(day, day, (a, b) => {
        expect(lastPlayed(a, b)).toMatch(/^(today|yesterday|\d+ days ago|[A-Z][a-z]{2} \d{1,2}(, \d{4})?)$/);
      }),
    );
  });
});
