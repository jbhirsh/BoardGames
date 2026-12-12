// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { SETUP_GAMES, setupCardFor, supportedCount } from '../data/setup';

describe('setup cards, for any player count', () => {
  it('supportedCount gives a count the card covers or nothing, never another', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SETUP_GAMES), fc.integer({ min: -5, max: 40 }), (slug, players) => {
        const card = setupCardFor(slug)!;
        const got = supportedCount(card, players);
        expect(got === null || (got === players && card.counts.includes(got))).toBe(true);
        expect(got === null).toBe(!card.counts.includes(players));
      }),
    );
  });

  it('a covered count always gives lines with their own ids, each citing a page', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SETUP_GAMES), fc.integer({ min: 0, max: 40 }), (slug, players) => {
        const card = setupCardFor(slug)!;
        const n = supportedCount(card, players);
        fc.pre(n !== null);
        const lines = card.lines(n!, false);
        expect(lines.length).toBeGreaterThan(0);
        expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
        expect(lines.every((l) => l.id === 'pick-first' || (Number.isInteger(l.page) && l.page! > 0))).toBe(true);
      }),
    );
  });
});
