// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { eq } from 'drizzle-orm';
import { games, ownerAwards, rulebooks } from '../../api/_db/schema';
import { listGames } from '../../api/_resolvers/games';
import { artPath } from '../../api/_lib/blobFiles';
import { testApi, type TestApi } from './helpers/api';
import { importCollection, indexedHash, indexedSize } from './helpers/importCollection';
import { curated, seed as seedRows } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

const COLLECTION = seed.collection as CollectionGame[];
const BASE = 'https://store1.public.blob.vercel-storage.com';

/** The seed's collection as the answer gives it before anything is indexed: no art, and its rulebooks with no file. */
const unindexed = COLLECTION.map((g) => ({
  ...g,
  weight: null,
  rpgId: null,
  subgames: g.subgames.map((s) => ({ ...s, weight: null, keywords: [], art: null })),
  art: null,
  rulebooks: g.rulebooks.map((r) => ({ ...r, url: null, size: null, hash: null })),
}));

/** As it is once the made-up index (importCollection's `indexed`) has run, with the store at BASE. */
const indexed = COLLECTION.map((g) => ({
  ...g,
  weight: null,
  rpgId: null,
  subgames: g.subgames.map((s) => ({ ...s, weight: null, keywords: [], art: null })),
  art: { url: `${BASE}/${artPath(g.id, indexedHash(`art ${g.id}`))}`, hash: indexedHash(`art ${g.id}`), edge: null },
  rulebooks: g.rulebooks.map((r) => ({
    ...r,
    url: `${BASE}/rules/${r.key}.pdf`,
    size: indexedSize(r.key),
    hash: indexedHash(`pdf ${r.key}`),
  })),
}));

describe("the games query's collection", () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await testDb();
  });
  afterEach(() => db.close());
  const deps = () => ({ db: () => Promise.resolve(db.db) });
  const answer = () => listGames(deps(), BASE);

  it('is empty before the import', async () => {
    expect((await answer()).collection).toEqual([]);
  });

  it('gives back the seed it was imported from, game for game in its order, with no files before the index run', async () => {
    await importCollection(db.db, COLLECTION);
    expect((await answer()).collection).toEqual(unindexed);
  });

  it("names each indexed game's art and rulebook at the store, with the sizes and hashes", async () => {
    await importCollection(db.db, COLLECTION, { indexed: true });
    expect((await answer()).collection).toEqual(indexed);
  });

  it('names a rulebook the site found under site/rules/, and every other at rules/<key>.pdf', async () => {
    await importCollection(db.db, COLLECTION, { indexed: true });
    await db.db.update(rulebooks).set({ inSite: true }).where(eq(rulebooks.key, 'azul'));
    const shelf = (await answer()).collection;
    expect(shelf.find((g) => g.id === 'azul')!.rulebooks[0].url).toBe(`${BASE}/site/rules/azul.pdf`);
    expect(shelf.find((g) => g.id === 'catan')!.rulebooks[0].url).toBe(`${BASE}/rules/catan.pdf`);
  });

  it('gives a blank time for an owned game with none, rather than failing the whole answer', async () => {
    await importCollection(db.db, COLLECTION);
    await db.db.update(games).set({ dur: null, minutes: 0 }).where(eq(games.id, 'azul'));
    const shelf = (await answer()).collection;
    expect(shelf.find((g) => g.id === 'azul')!.dur).toBe('');
    expect(shelf.find((g) => g.id === 'catan')!.dur).not.toBe('');
  });

  it('names no file where no store is configured, or until a file has been indexed', async () => {
    await importCollection(db.db, COLLECTION, { indexed: true });
    const none = (await listGames(deps(), null)).collection;
    expect(none.every((g) => g.art === null && g.rulebooks.every((r) => r.url === null))).toBe(true);
    // The size and hash are still the database's own: only the address needs the store.
    expect(none[0].rulebooks[0].size).toBe(indexedSize(none[0].rulebooks[0].key));
  });

  it('carries no text: a rulebook is its address, size and hash, and nothing else', async () => {
    await importCollection(db.db, COLLECTION, { indexed: true });
    const [{ rulebooks }] = (await answer()).collection;
    expect(Object.keys(rulebooks[0]).sort()).toEqual(['hash', 'key', 'label', 'size', 'slug', 'sub', 'url']);
  });

  it('keeps the wishlist to the games wanted, and names an award by the collection game it is for', async () => {
    await seedRows(db.db, { gameRows: [curated()] });
    await importCollection(db.db, COLLECTION);
    const catan = COLLECTION.find((g) => g.id === 'catan')!;
    await db.db.insert(ownerAwards).values({ bggId: catan.bggId!, name: 'Fixture Prize', year: 2000 });
    const games = await answer();
    expect(games.wishlist.map((g) => g.id)).toEqual(['seti']);
    expect(games.bgg.find((b) => b.bggId === catan.bggId)?.name).toBe('Catan');
  });
});

describe('the collection over GraphQL', () => {
  let api: TestApi;
  beforeEach(() => {
    api = testApi(() => ({ blobBase: BASE }));
  });
  afterEach(() => api.close());

  it("answers a role-playing game's item id, on the shelf and on the wishlist", async () => {
    await seedRows(await api.db(), {
      gameRows: [
        curated({ id: 'shelf', name: 'Shelf', status: 'owned', rpgId: 11, bggId: null }),
        curated({ id: 'wish', name: 'Wish', status: 'wanted', rpgId: 22, bggId: null }),
      ],
    });
    const { data, errors } = await api.run('query { games { collection { id rpgId } wishlist { id rpgId } } }');
    expect(errors).toEqual([]);
    expect(data).toEqual({
      games: { collection: [{ id: 'shelf', rpgId: 11 }], wishlist: [{ id: 'wish', rpgId: 22 }] },
    });
  });

  it("answers each field in the seed's shape, its status as the enum, and the files' addresses", async () => {
    await importCollection(await api.db(), COLLECTION, { indexed: true });
    const { data, errors } = await api.run(`query {
      games {
        collection {
          id status arriving group name players minPlayers maxPlayers dur minutes short description
          keywords video image art { url hash edge } bggId rpgId weight bggSummary
          detail { heading body } houseRules { name text } rulebooks { key sub slug label url size hash }
          subgames {
            slug kind name players minPlayers maxPlayers dur minutes short description video bggId weight keywords
            detail { heading body }
            art { url hash edge }
          }
        }
      }
    }`);
    expect(errors).toEqual([]);
    expect(data).toEqual({ games: { collection: indexed } });
  });
});

describe("a rulebook's differences from the owner's box", () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await testDb();
    await importCollection(db.db, COLLECTION, { indexed: true });
  });
  afterEach(() => db.close());
  const catan = async () =>
    (await listGames({ db: () => Promise.resolve(db.db) }, BASE)).collection.find((g) => g.id === 'catan')!
      .rulebooks[0];
  const store = (changes: unknown) =>
    db.db
      .update(rulebooks)
      .set({ changes: typeof changes === 'string' ? changes : JSON.stringify(changes) })
      .where(eq(rulebooks.key, 'catan'));

  it('answers the stored rows, leaving out any without both sides', async () => {
    const whole = { says: 'Player aid', use: 'Building costs card' };
    await store([
      whole,
      { says: 'Card trays', use: '' },
      { says: '', use: 'Loose stacks' },
      { says: 'Card trays' },
      { use: 'Two coins' },
      { says: 1, use: 'Two coins' },
      { says: 'Card trays', use: 2 },
      null,
    ]);
    expect((await catan()).changes).toEqual([whole]);
  });

  it('has no field where nothing differs, or the stored value is no list', async () => {
    for (const stored of [null, [], [{ says: 'Card trays' }], { says: 'a', use: 'b' }, 'Player aid', '[{']) {
      await store(stored);
      expect(await catan()).not.toHaveProperty('changes');
    }
  });
});
