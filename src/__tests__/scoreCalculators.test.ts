// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { COLLECTION } from './helpers/collection';
import { SCORE_PAD_KEYS, scorePadFor, scorePadLink } from '../data/scoreCalculators';

describe('the score pads written in code', () => {
  it('are the four games no stored card can draw', () => {
    expect([...SCORE_PAD_KEYS].sort()).toEqual([
      '7-wonders',
      'dominion',
      'dungeon-crawler-carl-unstoppable',
      'ticket-to-ride',
    ]);
  });

  it.each(SCORE_PAD_KEYS)('%s is a game in the collection', (slug) => {
    expect(COLLECTION.some((g) => g.slug === slug)).toBe(true);
  });

  it('finds a pad by its game, and none for a game inside one', () => {
    expect(scorePadFor('7-wonders')).toEqual({ kind: 'seven-wonders' });
    expect(scorePadFor('dominion', 'intrigue')).toBeUndefined();
    expect(scorePadFor('uno')).toBeUndefined();
    expect(scorePadFor(undefined)).toBeUndefined();
  });

  it("links a rules tab to its game's pad, set for the tab where it can be", () => {
    expect(scorePadLink('ticket-to-ride', 'europe')).toBe('/score/ticket-to-ride?map=europe');
    expect(scorePadLink('dominion', 'intrigue')).toBe('/score/dominion');
    expect(scorePadLink('dominion')).toBe('/score/dominion');
    expect(scorePadLink('catan')).toBeNull();
  });
});
