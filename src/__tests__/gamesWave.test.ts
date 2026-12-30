// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { open } from '../../api/_db/connection';
import { listGames } from '../../api/_resolvers/games';
import { curated, seed } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

let current: TestDb | undefined;
afterEach(() => {
  current?.close();
  current = undefined;
});

describe('the games query’s database reads', () => {
  it('go to the database in one round trip', async () => {
    current = await testDb();
    await seed(current.db, { gameRows: [curated(), curated({ id: 'azul', name: 'Azul', status: 'owned' })] });
    const sent: string[] = [];
    const { db, client } = open(
      { url: `file:${current.path}` },
      (raw) =>
        new Proxy(raw, {
          get(target, key) {
            const value: unknown = Reflect.get(target, key, target);
            if (typeof value !== 'function') return value;
            return (...args: unknown[]): unknown => {
              if (key === 'execute' || key === 'batch') sent.push(key);
              return Reflect.apply(value, target, args);
            };
          },
        }),
    );
    try {
      const answer = await listGames({ db: () => Promise.resolve(db) }, null);
      expect(answer.wishlist.map((g) => g.id)).toEqual(['seti']);
      expect(answer.collection.map((g) => g.id)).toEqual(['azul']);
      expect(sent).toEqual(['batch']);
    } finally {
      client.close();
    }
  });
});
