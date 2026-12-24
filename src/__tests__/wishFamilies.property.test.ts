// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import type { WishlistItem } from '../data/types';
import { collapseFamilies } from '../utils/wishFamilies';

const NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];

/** A wishlist whose games name, or don't, another game to expand, loops and strangers included. */
const wishlists = fc
  .uniqueArray(fc.constantFrom(...NAMES), { minLength: 1, maxLength: NAMES.length })
  .chain((names) =>
    fc.tuple(
      fc.constant(names),
      fc.array(fc.option(fc.constantFrom(...NAMES, 'Owned'), { nil: undefined }), {
        minLength: names.length,
        maxLength: names.length,
      }),
    ),
  )
  .map(([names, expands]) =>
    names.map((name, i): WishlistItem => ({
      source: 'curated',
      blurb: '',
      id: name.toLowerCase(),
      name,
      desc: '',
      yt: '',
      players: '',
      type: 'strategy',
      min: 1,
      max: 2,
      dur: '10 min',
      mins: 10,
      kw: ['strategy'],
      awards: [],
      ...(expands[i] ? { expands: expands[i] } : {}),
    })),
  );

describe('collapseFamilies, for any wishlist', () => {
  it('never throws, and shows every game once: as an entry or as a page of one', async () => {
    await fc.assert(
      fc.property(wishlists, (all) => {
        const { items, pagesOf } = collapseFamilies(all, all);
        const seen = items.flatMap((w) => (pagesOf.get(w.id) ?? [w]).map((p) => p.id));
        expect([...seen].sort()).toEqual(all.map((w) => w.id).sort());
        expect(items.length).toBeLessThanOrEqual(all.length);
      }),
    );
  });

  it('keeps every page of a family however few of its games the filters leave', async () => {
    await fc.assert(
      fc.property(wishlists, fc.nat(), (all, cut) => {
        const shown = all.slice(cut % all.length);
        const whole = collapseFamilies(all, all);
        const part = collapseFamilies(shown, all);
        for (const [id, pages] of part.pagesOf) {
          const full = [...whole.pagesOf.values()].find((p) => p.some((q) => q.id === id));
          expect(new Set(pages.map((p) => p.id))).toEqual(new Set(full?.map((p) => p.id)));
        }
      }),
    );
  });
});
