// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Game, SubGame } from '../data/types';
import { SHELF } from './helpers/collection';
import { blankVersions, bookGroups, hasVersionPager, versionPages } from '../utils/versions';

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
    expect(groups[0].ask).toBe('Which game are you playing?');
    expect(groups[1].ask).toBe('Which box are you playing?');
    expect(groups[1].books[0].part).toBe('monster-box-of-monsters');
  });

  it('is nothing for a game that is not a series', () => {
    expect(bookGroups(SHELF.find((g) => g.slug === 'catan')!)).toBeNull();
  });
});

describe('blankVersions and versionPages', () => {
  const base = SHELF.find((g) => g.slug === 'catan')!;
  const dunwich = { slug: 'dunwich', name: 'Dunwich', kind: 'expansion', min: 1, max: 8 } as SubGame;
  const arkham = { ...base, slug: 'arkham', name: 'Arkham', min: 1, max: 8, subgames: [dunwich] } as Game;

  it('makes an add-on with no rulebook one more page after the rulebooks', () => {
    expect(blankVersions(arkham)).toEqual([dunwich]);
    expect(hasVersionPager(arkham)).toBe(true);
    expect(versionPages(arkham)).toEqual([
      { part: undefined, label: 'Base game' },
      { part: 'dunwich', label: 'Dunwich' },
    ]);
  });

  it('leaves out an add-on with a rulebook of its own, and a game with no rulebook', () => {
    expect(blankVersions({ ...arkham, subgames: [{ ...dunwich, rules: '/d.pdf' }] })).toEqual([]);
    expect(blankVersions({ ...arkham, rules: undefined })).toEqual([]);
    expect(blankVersions({ ...arkham, subgames: undefined })).toEqual([]);
  });
});

describe('bookGroups with add-ons of their own books', () => {
  const book = (slug: string) => ({ slug, label: slug, pdf: `${slug}.pdf` });
  const hogwarts = SHELF.find((g) => g.slug === 'hogwarts-battle')!;
  const extra = (slug: string) => ({ ...hogwarts.subgames![0], slug, name: slug, rules: `${slug}.pdf`, moreRules: [] });
  const game: Game = {
    ...hogwarts,
    moreRules: [book('core-2')],
    subgames: [extra('one'), extra('two')] as SubGame[],
  };

  it('gives each add-on only its own book', () => {
    const groups = bookGroups(game)!;
    expect(groups.map((g) => g.books.map((b) => b.part))).toEqual([[undefined, 'core-2'], ['one'], ['two']]);
  });
});
