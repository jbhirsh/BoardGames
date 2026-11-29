import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { collectionGame, type AnsweredGame, type AnsweredRulebook, type AnsweredSubGame } from '../data/collection';
import { KW } from '../data/keywords';
import type { Game, GroupId, SubGameKind } from '../data/types';

// The adapter (src/data/collection.ts) over any collection the games query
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
  }),
  own: fc.boolean(),
  label: nullable(fc.string({ minLength: 1 })),
  more: fc.uniqueArray(slug, { maxLength: 3 }),
});

/** Rulebooks named the way the import names them: <game>, or <game>.<slug>. */
function rulebooks(id: string, own: boolean, label: string | null, more: string[], sub: string | null) {
  const books: AnsweredRulebook[] = [];
  if (own) books.push({ key: sub ? `${id}.${sub}` : id, sub, slug: null, label });
  for (const m of more) books.push({ key: `${id}.${m}`, sub, slug: m, label: `Tab ${m}` });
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
    bggSummary: fc.boolean(),
    houseRules: fc.array(fc.record({ name: fc.string(), text: fc.string() }), { maxLength: 3 }),
    own: fc.boolean(),
    label: nullable(fc.string({ minLength: 1 })),
    more: fc.uniqueArray(slug, { maxLength: 3 }),
    subs: fc.uniqueArray(sub, { maxLength: 4, selector: (s) => s.game.slug }),
  })
  .map(({ own, label, more, subs, ...g }) => ({
    ...g,
    status: g.arriving === null ? ('OWNED' as const) : ('ARRIVING' as const),
    rulebooks: [
      ...rulebooks(g.id, own, label, more, null),
      ...subs.flatMap((s) => rulebooks(g.id, s.own, s.label, s.more, s.game.slug)),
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

  it('opens each rulebook it lists, once, at /rules/<key>.pdf, under the game it is for', () => {
    fc.assert(
      fc.property(game, (g) => {
        const out = collectionGame(g);
        expect(pdfsOf(out).sort()).toEqual(g.rulebooks.map((r) => `/rules/${r.key}.pdf`).sort());
        for (const s of out.subgames ?? []) {
          const mine = g.rulebooks.filter((r) => r.sub === s.slug).map((r) => `/rules/${r.key}.pdf`);
          expect([...(s.rules ? [s.rules] : []), ...(s.moreRules ?? []).map((r) => r.pdf)]).toEqual(mine);
        }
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
});
