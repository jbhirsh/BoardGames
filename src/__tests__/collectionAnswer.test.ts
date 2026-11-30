import { describe, expect, it } from 'vitest';
import { knownStatuses, readCollection, type BuildFiles, type UncheckedGame } from '../utils/collectionAnswer';
import { ANSWERED, COMING_SOON, SHELF } from './helpers/collection';

/** Every file the seed's collection names, as a build with them all has them. */
const ALL: BuildFiles = {
  rulebooks: Object.fromEntries(
    ANSWERED.flatMap((g) => g.rulebooks.map((r) => [`/rules/${r.key}.pdf`, 1000] as const)),
  ),
  art: new Set(ANSWERED.map((g) => g.image)),
};

const catan = ANSWERED.find((g) => g.id === 'catan')!;

describe('readCollection', () => {
  it("splits the seed's answer into the shelf and Coming Soon, each in the owner's order", () => {
    expect(readCollection(ANSWERED, ALL)).toEqual({ shelf: SHELF, comingSoon: COMING_SOON });
  });

  it("leaves out a game filed under a group this build doesn't know, and a game inside one of an unknown kind", () => {
    const answered: UncheckedGame[] = [
      { ...catan, id: 'newer', group: 'solo' },
      { ...catan, subgames: catan.subgames.map((s, i) => (i === 0 ? { ...s, kind: 'legacy' } : s)) },
    ];
    const { shelf } = readCollection(answered, ALL);
    expect(shelf.map((g) => g.slug)).toEqual(['catan']);
    expect(shelf[0].subgames!.map((s) => s.slug)).toEqual(catan.subgames.slice(1).map((s) => s.slug));
  });

  it('leaves off a rulebook this build has no file for, so its Rules link searches the web', () => {
    const own = `/rules/${catan.id}.pdf`;
    const rulebooks = { ...ALL.rulebooks };
    delete rulebooks[own];
    const [game] = readCollection([catan], { ...ALL, rulebooks }).shelf;
    expect(game.rules).toBeUndefined();
    expect(game.rulesLabel).toBeUndefined();
    // Its games inside keep theirs.
    expect(game.subgames!.some((s) => s.rules)).toBe(true);
  });

  it("leaves off a game inside one's rulebook, and a further rulebook, this build lacks", () => {
    const [sub] = catan.subgames;
    const books = [
      ...catan.rulebooks,
      { key: `${catan.id}.extra`, sub: null, slug: 'extra', label: 'Extra' },
      { key: `${catan.id}.${sub.slug}.more`, sub: sub.slug, slug: 'more', label: 'More' },
    ];
    const withSome = { ...ALL.rulebooks, [`/rules/${catan.id}.extra.pdf`]: 5 };
    delete withSome[`/rules/${catan.id}.${sub.slug}.pdf`];
    const [game] = readCollection([{ ...catan, rulebooks: books }], { ...ALL, rulebooks: withSome }).shelf;
    expect(game.moreRules).toEqual([{ slug: 'extra', label: 'Extra', pdf: `/rules/${catan.id}.extra.pdf` }]);
    const inside = game.subgames!.find((s) => s.slug === sub.slug)!;
    expect(inside.rules).toBeUndefined();
    expect(inside.moreRules).toBeUndefined();
  });

  it('leaves off box art this build has no file for, so its place stays empty', () => {
    const [game] = readCollection([catan], { ...ALL, art: new Set() }).shelf;
    expect(game.img).toBeUndefined();
    expect(game.name).toBe('Catan');
  });

  it('gives nothing for an empty answer', () => {
    expect(readCollection([], ALL)).toEqual({ shelf: [], comingSoon: [] });
  });
});

describe('knownStatuses', () => {
  it('holds for the seed, and for none, and fails on any status this build does not know', () => {
    expect(knownStatuses(ANSWERED)).toBe(true);
    expect(knownStatuses([])).toBe(true);
    expect(knownStatuses([...ANSWERED, { status: 'SOLD' }])).toBe(false);
    expect(knownStatuses([{ status: '' }])).toBe(false);
  });
});
