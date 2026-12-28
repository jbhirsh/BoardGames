// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { COLLECTION } from './helpers/collection';
import { SCORE_PAD_KEYS, scorePadFor, scorePadLink } from '../data/scoreCalculators';

describe('the score pads written in code', () => {
  it('are the games no stored card can draw', () => {
    expect([...SCORE_PAD_KEYS].sort()).toEqual([
      '7-wonders',
      '7-wonders/7-wonders-duel',
      'arkham-horror-remastered',
      'azul',
      'catan',
      'catan/5-6-player-extension',
      'catan/cities-and-knights',
      'dominion',
      'dungeon-crawler-carl-unstoppable',
      'taco-vs-burrito',
      'ticket-to-ride',
    ]);
  });

  it.each(SCORE_PAD_KEYS)('%s is a game in the collection', (key) => {
    const [slug, part] = key.split('/');
    const game = COLLECTION.find((g) => g.slug === slug);
    expect(game).toBeDefined();
    // 7 Wonders Duel joined the live collection after the fixture was taken.
    if (part && part !== '7-wonders-duel') expect(game!.subgames?.map((s) => s.slug)).toContain(part);
  });

  it('finds a pad by its game, or a game inside one, and none for the rest', () => {
    expect(scorePadFor('7-wonders')).toMatchObject({ kind: 'pad', spec: { name: '7 Wonders' } });
    expect(scorePadFor('7-wonders', '7-wonders-duel')).toMatchObject({ kind: 'pad' });
    expect(scorePadFor('dominion', 'intrigue')).toBeUndefined();
    expect(scorePadFor('uno')).toBeUndefined();
    expect(scorePadFor(undefined)).toBeUndefined();
  });

  it("links a rules tab to its game's pad, set for the tab where it can be", () => {
    expect(scorePadLink('ticket-to-ride', 'europe')).toBe('/score/ticket-to-ride?map=europe');
    expect(scorePadLink('dominion', 'intrigue')).toBe('/score/dominion');
    expect(scorePadLink('dominion')).toBe('/score/dominion');
    expect(scorePadLink('7-wonders', '7-wonders-duel')).toBe('/score/7-wonders/7-wonders-duel');
    expect(scorePadLink('7-wonders')).toBe('/score/7-wonders');
    expect(scorePadLink('catan', 'cities-and-knights')).toBe('/score/catan/cities-and-knights');
    expect(scorePadLink('uno')).toBeNull();
  });
});
