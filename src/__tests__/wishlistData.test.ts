// @vitest-environment node
import { describe, it, expect } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import { checked, gameRow } from '../../api/_db/validation';
import { COLLECTION } from './helpers/collection';
import { KW } from '../data/keywords';
import { normalizeName } from '../utils/normalizeName';
import { expectCoherentTable } from './coherentTable';
import { WISHLIST } from './helpers/wishlist';

/**
 * The 39 written wishlist entries (test-fixtures/game-room.fixture.json), which the tests and e2e
 * render too. The wishlist shares the collection's filter fields; keep them
 * coherent.
 */
describe('the seed wishlist', () => {
  it('holds 39 games rows the database takes', () => {
    expect(seed.wishlist).toHaveLength(39);
    for (const row of seed.wishlist) expect(() => checked(gameRow, row, row.id)).not.toThrow();
  });

  it('gives every entry its own BoardGameGeek id and its own art, named by its id', () => {
    const ids = WISHLIST.map((w) => w.bgg);
    for (const id of ids) expect(Number.isInteger(id) && (id as number) > 0).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    // The seed's `image` is its pre-storage path (#384); shown art comes from
    // the answer.
    for (const row of seed.wishlist)
      expect(row.image, row.id).toMatch(new RegExp(`^/images/wishlist/${row.id}\\.webp$`));
    for (const w of WISHLIST) expect(w.img, w.id).toBe(`/art/${w.id}.webp`);
  });

  it('names, for every expansion, a base game in the collection or on the wishlist', () => {
    const known = new Set([...COLLECTION, ...WISHLIST].map((g) => g.name));
    const expansions = WISHLIST.filter((w) => w.expands);
    expect(expansions.map((w) => w.id)).toEqual(
      expect.arrayContaining(['catan-seafarers', 'dominion-seaside', 'dominion-prosperity', 'wyrmspan-dragon-academy']),
    );
    for (const w of expansions) expect(known.has(w.expands!), `${w.id}: ${w.expands}`).toBe(true);
  });

  it('gives every entry a name no other entry matches', () => {
    // The API refuses duplicate normalized names, so two sharing one
    // would block each other's edits.
    const keys = WISHLIST.map((w) => normalizeName(w.name));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(WISHLIST.map((w) => [w.id, w] as const))('%s has coherent filter fields', (id, w) => {
    // The filter treats `mins` as `dur`'s long end, so a 40–80 min game
    // at 60 passes "Up to 60".
    expectCoherentTable(w, id);
    expect(w.dur).toMatch(/(min|hrs?)$/);
    expect(w.kw.length).toBeGreaterThan(0);
    for (const k of w.kw) expect(Object.keys(KW)).toContain(k);
  });
});
