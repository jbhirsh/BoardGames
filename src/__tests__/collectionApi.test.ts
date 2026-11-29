// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import seed from '../../data/seed.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { ownerAwards } from '../../api/_db/schema';
import { listGames } from '../../api/_resolvers/games';
import { testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { curated, seed as seedRows } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

const COLLECTION = seed.collection as CollectionGame[];

describe("the games query's collection", () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await testDb();
  });
  afterEach(() => db.close());
  const deps = () => ({ db: async () => db.db });

  it('is empty before the import', async () => {
    expect((await listGames(deps())).collection).toEqual([]);
  });

  it('gives back the seed it was imported from, game for game in its order', async () => {
    await importCollection(db.db, COLLECTION);
    expect((await listGames(deps())).collection).toEqual(seed.collection);
  });

  it('keeps the wishlist to the games wanted, and names an award by the collection game it is for', async () => {
    await seedRows(db.db, { gameRows: [curated()] });
    await importCollection(db.db, COLLECTION);
    const catan = COLLECTION.find((g) => g.id === 'catan')!;
    await db.db.insert(ownerAwards).values({ bggId: catan.bggId!, name: 'Fixture Prize', year: 2000 });
    const answer = await listGames(deps());
    expect(answer.wishlist.map((g) => g.id)).toEqual(['seti']);
    expect(answer.bgg.find((b) => b.bggId === catan.bggId)?.name).toBe('Catan');
  });
});

describe('the collection over GraphQL', () => {
  let api: TestApi;
  beforeEach(() => {
    api = testApi();
  });
  afterEach(() => api.close());

  it("answers each field in the seed's shape, its status as the enum", async () => {
    await importCollection(await api.db(), COLLECTION);
    const { data, errors } = await api.run(`query {
      games {
        collection {
          id status arriving group name players minPlayers maxPlayers dur minutes short description
          keywords video image bggId bggSummary
          detail { heading body } houseRules { name text } rulebooks { key sub slug label }
          subgames {
            slug kind name players minPlayers maxPlayers dur minutes short description video bggId
            detail { heading body }
          }
        }
      }
    }`);
    expect(errors).toEqual([]);
    expect(data).toEqual({ games: { collection: seed.collection } });
  });
});
