// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { WishlistItem } from '../data/types';
import { collapseFamilies, familyOf, versionLabel } from '../utils/wishFamilies';

const game = (id: string, name: string, expands?: string): WishlistItem => ({
  source: 'curated',
  blurb: '',
  id,
  name,
  desc: '',
  yt: '',
  players: '',
  type: 'strategy',
  min: 1,
  max: 4,
  dur: '30 min',
  mins: 30,
  kw: ['strategy'],
  awards: [],
  ...(expands ? { expands } : {}),
});

const wingspan = game('wingspan', 'Wingspan');
const wyrmspan = game('wyrmspan', 'Wyrmspan', 'Wingspan');
const academy = game('academy', 'Wyrmspan: Dragon Academy', 'Wingspan');
const seaside = game('seaside', 'Dominion: Seaside', 'Dominion');
const prosperity = game('prosperity', 'Dominion: Prosperity', 'Dominion');
const legacy = game('legacy', 'Pandemic Legacy: Season 1', 'Pandemic');
const azul = game('azul', 'Azul');
const all = [azul, legacy, prosperity, seaside, wingspan, wyrmspan, academy];

describe('collapseFamilies', () => {
  it('folds a base game on the wishlist and its versions into the base game, whose page comes first', () => {
    const { items, pagesOf } = collapseFamilies(all, all);
    expect(items.map((w) => w.id)).toEqual(['azul', 'legacy', 'prosperity', 'wingspan']);
    expect(pagesOf.get('wingspan')!.map((w) => w.id)).toEqual(['wingspan', 'wyrmspan', 'academy']);
  });

  it('folds the wished expansions of a game in the collection into one entry, in list order', () => {
    const { pagesOf } = collapseFamilies(all, all);
    expect(pagesOf.get('prosperity')!.map((w) => w.id)).toEqual(['prosperity', 'seaside']);
  });

  it('leaves a game alone when nothing else shares its family', () => {
    const { items, pagesOf } = collapseFamilies(all, all);
    expect(items).toContain(legacy);
    expect(items).toContain(azul);
    expect(pagesOf.has('legacy')).toBe(false);
    expect(pagesOf.has('azul')).toBe(false);
  });

  it('keeps a family whose first page the filters hide, standing where its first shown page was', () => {
    const { items, pagesOf } = collapseFamilies([azul, wyrmspan], all);
    expect(items.map((w) => w.id)).toEqual(['azul', 'wingspan']);
    expect(pagesOf.get('wingspan')).toHaveLength(3);
  });

  it('follows an expansion of an expansion up to the game it hangs on', () => {
    const chained = game('academy', 'Wyrmspan: Dragon Academy', 'Wyrmspan');
    const { pagesOf } = collapseFamilies([wingspan, wyrmspan, chained], [wingspan, wyrmspan, chained]);
    expect(pagesOf.get('wingspan')!.map((w) => w.id)).toEqual(['wingspan', 'wyrmspan', 'academy']);
  });

  it('ends on a loop in the data', () => {
    const a = game('a', 'A', 'B');
    const b = game('b', 'B', 'A');
    expect(collapseFamilies([a, b], [a, b]).items).toHaveLength(2);
  });
});

describe('familyOf', () => {
  it('is every page of the family, whichever member it is asked about', () => {
    expect(familyOf(academy, all).map((w) => w.id)).toEqual(['wingspan', 'wyrmspan', 'academy']);
  });

  it('is just the game when it is alone', () => {
    expect(familyOf(azul, all)).toEqual([azul]);
  });
});

describe('versionLabel', () => {
  it('drops the name of the game it belongs to', () => {
    const pages = familyOf(academy, all);
    expect(versionLabel(academy, pages)).toBe('Dragon Academy');
    expect(versionLabel(seaside, familyOf(seaside, all))).toBe('Seaside');
  });

  it('keeps a name with no such lead', () => {
    expect(versionLabel(wyrmspan, familyOf(wyrmspan, all))).toBe('Wyrmspan');
  });
});
