// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { SHELF } from './helpers/collection';
import { bookGroups, hasVersionPager } from '../utils/versions';

describe('hasVersionPager', () => {
  it('covers the games with a base and add-ons, and leaves the tabbed ones alone', () => {
    expect(SHELF.filter(hasVersionPager).map((g) => g.slug)).toEqual([
      'one-night-werewolf',
      'catan',
      'dominion',
      'ticket-to-ride',
    ]);
  });
});

describe('bookGroups', () => {
  const hogwarts = SHELF.find((g) => g.slug === 'hogwarts-battle')!;

  it("splits Hogwarts Battle into its games and the Monster Box's boxes", () => {
    const groups = bookGroups(hogwarts)!;
    expect(groups.map((g) => g.books.length)).toEqual([7, 4]);
    expect(groups[0]!.ask).toBe('Which game are you playing?');
    expect(groups[1]!.ask).toBe('Which box are you playing?');
    expect(groups[1]!.books[0]!.part).toBe('monster-box-of-monsters');
  });

  it('is nothing for a game that is not a series', () => {
    expect(bookGroups(SHELF.find((g) => g.slug === 'catan')!)).toBeNull();
  });
});
