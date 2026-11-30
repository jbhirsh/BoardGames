import { describe, it, expect } from 'vitest';
import { GROUPS, WISHLIST_TYPES } from '../data/keywords';
import type { WishlistType } from '../data/types';
import { GROUP_CHOICES, groupForSection } from '../utils/moveGroup';

describe('groupForSection', () => {
  it('maps the clear sections and leaves the rest for the owner', () => {
    expect((Object.keys(WISHLIST_TYPES) as WishlistType[]).map((t) => [t, groupForSection(t)])).toEqual([
      ['two-player', 'strat'],
      ['coop', 'coop'],
      ['strategy', 'strat'],
      ['heavy', 'strat'],
      ['party', 'party'],
      ['suggested', ''],
    ]);
  });

  it("only ever picks one of the collection's groups, which the dialog offers in order", () => {
    expect(GROUP_CHOICES).toEqual(Object.keys(GROUPS));
    for (const t of Object.keys(WISHLIST_TYPES) as WishlistType[]) {
      const g = groupForSection(t);
      if (g !== '') expect(GROUP_CHOICES).toContain(g);
    }
  });
});
