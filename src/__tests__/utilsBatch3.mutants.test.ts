// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Game, SubGame, WishlistItem } from '../data/types';
import { bookGroups, hasVersionPager } from '../utils/versions';
import { awardKey, awardsSummary, mergeAwards, sameAwards } from '../utils/awards';
import { indexFamilies } from '../utils/wishFamilies';

const sub = (slug: string, min: number, max: number, extra: Partial<SubGame> = {}): SubGame =>
  ({ slug, name: slug.toUpperCase(), short: slug, min, max, kind: 'expansion', ...extra }) as SubGame;
const game = (min: number, max: number, subgames: SubGame[], extra: Partial<Game> = {}): Game =>
  ({ slug: 'g', name: 'G', short: 'g', min, max, rules: '/g.pdf', subgames, ...extra }) as Game;

describe('hasVersionPager, closely', () => {
  it('is true for a base game and an add-on that seat a run of counts between them', () => {
    expect(hasVersionPager(game(2, 4, [sub('a', 5, 6, { rules: '/a.pdf' })]))).toBe(true);
    expect(hasVersionPager(game(4, 6, [sub('a', 2, 3, { rules: '/a.pdf' })]))).toBe(true);
  });

  it('is false when the game has no rulebook of its own', () => {
    expect(hasVersionPager(game(2, 4, [sub('a', 5, 6, { rules: '/a.pdf' })], { rules: undefined }))).toBe(false);
  });

  it('is false for a deck, and for a game with further rulebooks of its own', () => {
    expect(hasVersionPager(game(2, 4, [sub('a', 2, 4, { rules: '/a.pdf', kind: 'card-game' })]))).toBe(false);
    expect(
      hasVersionPager(
        game(2, 4, [sub('a', 5, 6, { rules: '/a.pdf' })], { moreRules: [{ slug: 'm', label: 'M', pdf: '/m.pdf' }] }),
      ),
    ).toBe(false);
  });

  it('is false when no add-on is a page, or only a card game has a rulebook, or one has more of its own', () => {
    expect(hasVersionPager(game(2, 4, []))).toBe(false);
    expect(hasVersionPager(game(2, 4, [sub('a', 5, 6, { kind: 'card-game' })]))).toBe(false);
    expect(hasVersionPager(game(2, 4, [sub('a', 5, 6, { rules: '/a.pdf', kind: 'card-game' }), sub('b', 2, 4)]))).toBe(
      false,
    );
    expect(
      hasVersionPager(
        game(2, 4, [sub('a', 5, 6, { rules: '/a.pdf', moreRules: [{ slug: 'm', label: 'M', pdf: '/m.pdf' }] })]),
      ),
    ).toBe(false);
  });

  it('is true for an add-on with no rulebook, a blank page, and leaves it out of the range', () => {
    expect(hasVersionPager(game(2, 4, [sub('a', 20, 20)]))).toBe(true);
    expect(hasVersionPager(game(2, 4, [sub('a', 20, 20, { kind: 'version' })]))).toBe(true);
    expect(hasVersionPager(game(2, 4, [sub('a', 2, 4, { kind: 'extension' })]))).toBe(false);
    expect(hasVersionPager(game(2, 4, [sub('a', 2, 4)], { rules: undefined }))).toBe(false);
  });

  it('counts only the games inside it that have a rulebook toward the range', () => {
    expect(hasVersionPager(game(2, 4, [sub('a', 5, 6, { rules: '/a.pdf' }), sub('b', 20, 20)]))).toBe(true);
    expect(hasVersionPager(game(2, 4, [sub('a', 5, 6, { rules: '/a.pdf' }), sub('b', 1, 1)]))).toBe(true);
  });

  it('reads the range from the lowest minimum and the highest maximum', () => {
    expect(
      hasVersionPager(game(3, 4, [sub('a', 2, 3, { rules: '/a.pdf' }), sub('b', 5, 6, { rules: '/b.pdf' })])),
    ).toBe(true);
  });

  it('allows eight counts and no more', () => {
    expect(hasVersionPager(game(1, 4, [sub('a', 5, 8, { rules: '/a.pdf' })]))).toBe(true);
    expect(hasVersionPager(game(1, 5, [sub('a', 6, 9, { rules: '/a.pdf' })]))).toBe(false);
  });

  it('is false when a count in the range is seated by nothing, wherever the hole is', () => {
    expect(hasVersionPager(game(2, 3, [sub('a', 5, 6, { rules: '/a.pdf' })]))).toBe(false);
    expect(hasVersionPager(game(2, 4, [sub('a', 6, 6, { rules: '/a.pdf' })]))).toBe(false);
    expect(
      hasVersionPager(game(2, 2, [sub('a', 3, 3, { rules: '/a.pdf' }), sub('b', 5, 5, { rules: '/b.pdf' })])),
    ).toBe(false);
  });

  it('seats the ends of every range', () => {
    // 2 is seated only by the game's minimum, 4 only by its maximum, 5 only by the add-on's minimum, 6 only by its maximum.
    expect(hasVersionPager(game(2, 4, [sub('a', 5, 6, { rules: '/a.pdf' })]))).toBe(true);
    // Each end of the add-on's range seats a count the game does not.
    expect(
      hasVersionPager(game(4, 4, [sub('a', 2, 3, { rules: '/a.pdf' }), sub('b', 5, 5, { rules: '/b.pdf' })])),
    ).toBe(true);
  });
});

describe('bookGroups, closely', () => {
  const series = (subs: SubGame[]) =>
    game(2, 4, subs, { moreRules: [{ slug: 'g2', label: 'Game 2', pdf: '/g2.pdf' }] });

  it('gives each add-on its own books, never another’s', () => {
    const groups = bookGroups(series([sub('a', 2, 4, { rules: '/a.pdf' }), sub('b', 2, 4, { rules: '/b.pdf' })]))!;
    expect(groups.map((g) => [g.name, g.books.map((b) => b.part)])).toEqual([
      ['G', [undefined, 'g2']],
      ['A', ['a']],
      ['B', ['b']],
    ]);
    expect(groups[1]!.ask).toBe('');
  });

  it('holds an add-on’s further rulebooks with it, and asks which box', () => {
    const groups = bookGroups(
      series([sub('a', 2, 4, { rules: '/a.pdf', moreRules: [{ slug: 'a-more', label: 'More', pdf: '/am.pdf' }] })]),
    )!;
    expect(groups[1]!.books.map((b) => b.part)).toEqual(['a', 'a-more']);
    expect(groups[1]!.ask).toBe('Which box are you playing?');
  });

  it('leaves out an add-on with no rulebook, and a game with no add-ons at all', () => {
    expect(bookGroups(series([sub('a', 2, 4)]))!.map((g) => g.name)).toEqual(['G']);
    const none = { ...series([]), subgames: undefined } as Game;
    expect(bookGroups(none)!.map((g) => g.name)).toEqual(['G']);
  });
});

describe('awards, closely', () => {
  it('keys an award by its letters and digits in lower case, whatever the language', () => {
    expect(awardKey('Spiel des Jahres', 2020)).toBe('spieldesjahres:2020');
    expect(awardKey('À la carte 2', 1999)).toBe('àlacarte2:1999');
    expect(awardKey('--', 1)).toBe(':1');
  });

  it('keeps the better result for one award and year, and the first on a tie', () => {
    const a = { name: 'Spiel', year: 2020, result: 'Nominee' };
    const b = { name: 'spiel', year: 2020, result: 'Winner' };
    expect(mergeAwards([a], [b])).toEqual([b]);
    expect(mergeAwards([b], [a])).toEqual([b]);
    const tie = { name: 'SPIEL', year: 2020, result: 'Nominee' };
    expect(mergeAwards([a], [tie])).toEqual([a]);
  });

  it('says its wins and nominations, one then many, or None', () => {
    expect(awardsSummary([])).toBe('None');
    expect(awardsSummary([{ result: 'Winner' }])).toBe('1 win');
    expect(awardsSummary([{ result: 'Nominee' }])).toBe('1 nomination');
    expect(
      awardsSummary([{ result: 'Winner' }, { result: 'Inductee' }, { result: 'Finalist' }, { result: 'Nominee' }]),
    ).toBe('2 wins · 2 nominations');
  });

  it('is the same list in any order, and not when sizes or contents differ', () => {
    const a = { name: 'X', year: 2000, result: 'Winner' };
    const b = { name: 'Y', year: 2001, result: 'Nominee' };
    expect(sameAwards([a, b], [b, a])).toBe(true);
    expect(sameAwards([a], [a, b])).toBe(false);
    expect(sameAwards([a, b], [a])).toBe(false);
    expect(sameAwards([a, a], [a, b])).toBe(false);
    expect(sameAwards([a, b], [a, { ...b, result: 'Winner' }])).toBe(false);
  });
});

describe('indexFamilies, closely', () => {
  const w = (name: string, expands?: string) => ({ id: name, name, ...(expands ? { expands } : {}) }) as WishlistItem;

  it('follows an expansion up five games and no further, so a loop ends', () => {
    const chain = ['N0', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7'].map((n, i, all) => w(n, all[i + 1]));
    const { headOf } = indexFamilies(chain);
    expect(headOf.has('N0')).toBe(false);
    expect(headOf.has('N1')).toBe(true);
  });
});
