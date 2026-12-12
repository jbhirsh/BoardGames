// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { collectionGame, type AnsweredGame, type AnsweredRulebook, type AnsweredSubGame } from '../data/collection';
import { GROUPS, KW } from '../data/keywords';
import { readCollection, type UncheckedGame } from '../utils/collectionAnswer';
import type { Game, GroupId, SubGameKind } from '../data/types';

// The adapter (src/data/collection.ts), and the page's reading of its answer
// (src/utils/collectionAnswer.ts), over any collection the games query
// could answer: any text, any numbers, any keywords, and any mix of
// rulebooks a game and the games inside it can have.

const KNOWN = Object.keys(KW);
const slug = fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,20}$/);
const nullable = <T>(arb: fc.Arbitrary<T>) => fc.option(arb, { nil: null });
const section = fc.record({ heading: fc.string(), body: fc.string() });
const table = {
  name: fc.string(),
  players: fc.string(),
  minPlayers: fc.integer(),
  maxPlayers: fc.integer(),
  dur: fc.string(),
  minutes: fc.integer(),
  short: fc.string(),
  video: fc.string(),
  bggId: nullable(fc.integer({ min: 1 })),
  detail: fc.array(section, { maxLength: 3 }),
};

/** A game inside one, with whether it has its own rulebook and its further ones' names. */
const sub = fc.record({
  game: fc.record({
    ...table,
    slug,
    kind: fc.constantFrom<SubGameKind>('expansion', 'extension', 'version', 'card-game'),
    description: nullable(fc.string()),
    keywords: fc.array(fc.oneof(fc.constantFrom(...KNOWN, 'constructor', 'toString', '__proto__'), fc.string()), {
      maxLength: 4,
    }),
  }),
  own: fc.boolean(),
  label: nullable(fc.string({ minLength: 1 })),
  more: fc.uniqueArray(slug, { maxLength: 3 }),
});

/** Rulebooks named the way the import names them: <game>, or <game>.<slug>; each with its file, or not yet indexed. */
function rulebooks(
  id: string,
  own: boolean,
  label: string | null,
  more: string[],
  sub: string | null,
  indexed: (key: string) => boolean,
) {
  const books: AnsweredRulebook[] = [];
  const file = (key: string) =>
    indexed(key)
      ? { url: `/rules/${key}.pdf`, size: key.length, hash: '0123456789ab' }
      : { url: null, size: null, hash: null };
  if (own) books.push({ key: sub ? `${id}.${sub}` : id, sub, slug: null, label, ...file(sub ? `${id}.${sub}` : id) });
  for (const m of more) books.push({ key: `${id}.${m}`, sub, slug: m, label: `Tab ${m}`, ...file(`${id}.${m}`) });
  return books;
}

const game: fc.Arbitrary<AnsweredGame> = fc
  .record({
    ...table,
    id: slug,
    arriving: nullable(fc.string({ minLength: 1 })),
    group: fc.constantFrom<GroupId>('social', 'word', 'party', 'strat', 'coop'),
    description: fc.string(),
    keywords: fc.array(fc.oneof(fc.constantFrom(...KNOWN, 'constructor', 'toString', '__proto__'), fc.string()), {
      maxLength: 5,
    }),
    image: fc.string(),
    art: nullable(fc.record({ url: fc.webUrl(), hash: fc.stringMatching(/^[0-9a-f]{12}$/) })),
    indexed: fc.func(fc.boolean()),
    bggSummary: fc.boolean(),
    houseRules: fc.array(fc.record({ name: fc.string(), text: fc.string() }), { maxLength: 3 }),
    own: fc.boolean(),
    label: nullable(fc.string({ minLength: 1 })),
    more: fc.uniqueArray(slug, { maxLength: 3 }),
    subs: fc.uniqueArray(sub, { maxLength: 4, selector: (s) => s.game.slug }),
  })
  .map(({ own, label, more, subs, indexed, ...g }) => ({
    ...g,
    status: g.arriving === null ? ('OWNED' as const) : ('ARRIVING' as const),
    rulebooks: [
      ...rulebooks(g.id, own, label, more, null, indexed),
      ...subs.flatMap((s) => rulebooks(g.id, s.own, s.label, s.more, s.game.slug, indexed)),
    ],
    subgames: subs.map((s): AnsweredSubGame => s.game),
  }));

/** Every rulebook path a game reads, its games inside its included. */
const pdfsOf = (g: Game) =>
  [g, ...(g.subgames ?? [])].flatMap((t) => [...(t.rules ? [t.rules] : []), ...(t.moreRules ?? []).map((r) => r.pdf)]);

describe('collectionGame, for any answered game', () => {
  it('never throws, and keeps its name, text, write-up and status', () => {
    fc.assert(
      fc.property(game, (g) => {
        const out = collectionGame(g);
        expect([out.slug, out.name, out.short, out.desc, out.detail]).toEqual([
          g.id,
          g.name,
          g.short,
          g.description,
          g.detail,
        ]);
        expect(out.arriving !== undefined).toBe(g.status === 'ARRIVING');
        expect(out.subgames?.map((s) => s.slug) ?? []).toEqual(g.subgames.map((s) => s.slug));
      }),
    );
  });

  it('opens each rulebook the answer has a file for, once, at that address, under the game it is for, and no other', () => {
    fc.assert(
      fc.property(game, (g) => {
        const out = collectionGame(g);
        const given = (books: AnsweredRulebook[]) => books.flatMap((r) => (r.url ? [r.url] : []));
        expect(pdfsOf(out).sort()).toEqual(given(g.rulebooks).sort());
        for (const s of out.subgames ?? []) {
          const mine = given(g.rulebooks.filter((r) => r.sub === s.slug));
          expect([...(s.rules ? [s.rules] : []), ...(s.moreRules ?? []).map((r) => r.pdf)]).toEqual(mine);
        }
      }),
    );
  });

  it('shows the art the answer gives, and none for a game it has none for', () => {
    fc.assert(
      fc.property(game, (g) => {
        expect(collectionGame(g).img).toBe(g.art?.url);
      }),
    );
  });

  it("keeps only the keywords this build knows, in the answer's order", () => {
    fc.assert(
      fc.property(game, (g) => {
        expect(collectionGame(g).kw).toEqual(g.keywords.filter((k) => KNOWN.includes(k)));
      }),
    );
  });

  it("keeps a game inside one's own known keywords, and none when it has no known one", () => {
    fc.assert(
      fc.property(game, (g) => {
        (collectionGame(g).subgames ?? []).forEach((out, i) => {
          const known = g.subgames[i]!.keywords.filter((k) => KNOWN.includes(k));
          expect(out.kw).toEqual(known.length > 0 ? known : undefined);
        });
      }),
    );
  });
});

/** An answer as the client gets it: a group or a kind may be one this build doesn't know. */
const unchecked: fc.Arbitrary<UncheckedGame> = fc
  .record({
    g: game,
    group: fc.option(fc.oneof(fc.string(), fc.constantFrom('constructor', '__proto__')), { nil: undefined }),
    kind: fc.option(fc.string(), { nil: undefined }),
  })
  .map(({ g, group, kind }) => ({
    ...g,
    group: group ?? g.group,
    subgames: g.subgames.map((s, i) => (i === 0 && kind !== undefined ? { ...s, kind } : s)),
  }));

describe('readCollection, for any answered collection', () => {
  it("never throws, keeps the answer's order, and shows only files the answer names", () => {
    fc.assert(
      fc.property(fc.array(unchecked, { maxLength: 6 }), (answered) => {
        const { shelf, comingSoon } = readCollection(answered);
        const known = answered.filter((g) => Object.hasOwn(GROUPS, g.group));
        expect(shelf.map((g) => g.slug)).toEqual(known.filter((g) => g.status === 'OWNED').map((g) => g.id));
        expect(comingSoon.map((g) => g.slug)).toEqual(known.filter((g) => g.status === 'ARRIVING').map((g) => g.id));
        const urls = new Set(answered.flatMap((g) => g.rulebooks.flatMap((r) => (r.url ? [r.url] : []))));
        const arts = new Set(answered.flatMap((g) => (g.art ? [g.art.url] : [])));
        for (const g of [...shelf, ...comingSoon]) {
          for (const pdf of pdfsOf(g)) expect(urls.has(pdf)).toBe(true);
          if (g.img !== undefined) expect(arts.has(g.img)).toBe(true);
          if (g.rulesLabel !== undefined) expect(g.rules).toBeDefined();
        }
      }),
    );
  });
});
