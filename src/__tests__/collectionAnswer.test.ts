// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { knownStatuses, readCollection, type UncheckedGame } from '../utils/collectionAnswer';
import { answeredWithFiles, ANSWERED, COMING_SOON, SHELF } from './helpers/collection';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { AnsweredGame } from '../data/collection';

const catan = ANSWERED.find((g) => g.id === 'catan')!;

describe('readCollection', () => {
  it("splits the seed's answer into the shelf and Coming Soon, each in the owner's order", () => {
    expect(readCollection(ANSWERED)).toEqual({ shelf: SHELF, comingSoon: COMING_SOON });
  });

  it("leaves out a game filed under a group this build doesn't know, and a game inside one of an unknown kind", () => {
    const answered: UncheckedGame[] = [
      { ...catan, id: 'newer', group: 'solo' },
      { ...catan, subgames: catan.subgames.map((s, i) => (i === 0 ? { ...s, kind: 'legacy' } : s)) },
    ];
    const { shelf } = readCollection(answered);
    expect(shelf.map((g) => g.slug)).toEqual(['catan']);
    expect(shelf[0].subgames!.map((s) => s.slug)).toEqual(catan.subgames.slice(1).map((s) => s.slug));
  });

  it('opens each rulebook at the address the answer gives it, with its size', () => {
    const [game] = readCollection([catan]).shelf;
    expect(game.rules).toBe('/rules/catan.pdf');
    expect(game.rulesBytes).toBe(catan.rulebooks.find((r) => r.key === 'catan')!.size);
    const [extension] = game.subgames!;
    expect(extension.rules).toBe(`/rules/catan.${extension.slug}.pdf`);
    expect(extension.rulesBytes).toBeGreaterThan(0);
  });

  it('leaves off a rulebook the answer has no file for, so its Rules link searches the web', () => {
    const rulebooks = catan.rulebooks.map((r) =>
      r.key === catan.id ? { ...r, url: null, size: null, hash: null } : r,
    );
    const [game] = readCollection([{ ...catan, rulebooks }]).shelf;
    expect(game.rules).toBeUndefined();
    expect(game.rulesBytes).toBeUndefined();
    expect(game.rulesLabel).toBeUndefined();
    // Its games inside keep theirs.
    expect(game.subgames!.some((s) => s.rules)).toBe(true);
  });

  it("leaves off a game inside one's rulebook, and a further rulebook, the answer has no file for", () => {
    const [sub] = catan.subgames;
    const file = (key: string) => ({ url: `/rules/${key}.pdf`, size: 5, hash: 'h' });
    const books = [
      ...catan.rulebooks.filter((r) => r.sub !== sub.slug),
      { key: `${catan.id}.extra`, sub: null, slug: 'extra', label: 'Extra', ...file(`${catan.id}.extra`) },
      { key: `${catan.id}.${sub.slug}`, sub: sub.slug, slug: null, label: null, url: null, size: null, hash: null },
      {
        key: `${catan.id}.${sub.slug}.more`,
        sub: sub.slug,
        slug: 'more',
        label: 'More',
        url: null,
        size: null,
        hash: null,
      },
    ];
    const [game] = readCollection([{ ...catan, rulebooks: books }]).shelf;
    expect(game.moreRules!.at(-1)).toEqual({
      slug: 'extra',
      label: 'Extra',
      pdf: `/rules/${catan.id}.extra.pdf`,
      bytes: 5,
    });
    const inside = game.subgames!.find((s) => s.slug === sub.slug)!;
    expect(inside.rules).toBeUndefined();
    expect(inside.moreRules).toBeUndefined();
  });

  it('shows the art in storage, and leaves the place empty for a game with none', () => {
    const [game] = readCollection([catan]).shelf;
    expect(game.img).toBe('/art/catan.webp');
    expect(readCollection([{ ...catan, art: null }]).shelf[0].img).toBeUndefined();
    expect(readCollection([{ ...catan, art: null }]).shelf[0].name).toBe('Catan');
  });

  it('reads an answer saved before the files moved to storage as a collection with no files, not a broken one', () => {
    const before = (seed.collection as AnsweredGame[]).map((g) => ({ ...g }));
    const { shelf, comingSoon } = readCollection(before);
    expect(shelf.length + comingSoon.length).toBe(before.length);
    for (const g of [...shelf, ...comingSoon]) {
      // The Card Deck's picture is its own icon, which needs no file from storage.
      expect(g.img).toBe(g.slug === 'card-deck' ? '/deck-icons/card-deck.svg' : undefined);
      expect(g.rules).toBeUndefined();
      expect(g.moreRules).toBeUndefined();
    }
    expect(answeredWithFiles(before)[0].art).not.toBeNull();
  });

  it('gives nothing for an empty answer', () => {
    expect(readCollection([])).toEqual({ shelf: [], comingSoon: [] });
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
