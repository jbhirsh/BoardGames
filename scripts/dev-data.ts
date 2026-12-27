// The games `npm run dev` shows (#780): the tests' fixture, written into a local SQLite file the first time. It never
// opens Turso, so nothing done on the dev server can reach the live site's data.

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import { open, type Env } from '../api/_db/connection.ts';
import { games } from '../api/_db/schema.ts';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import seed from '../test-fixtures/game-room.fixture.json' with { type: 'json' };
import { runMigrations } from './db.ts';

/**
 * Points the API at a local database, migrated and holding games, and answers its path. A database that already has a
 * game is left as it is, so edits made on the dev server stay.
 */
export async function prepareDevData(env: Env, path: string): Promise<string> {
  delete env.TURSO_DATABASE_URL;
  delete env.TURSO_AUTH_TOKEN;
  env.DEV_DB_PATH = path;
  mkdirSync(dirname(resolve(path)), { recursive: true });
  const { db, client } = open({ url: `file:${path}` });
  try {
    await runMigrations(db);
    if ((await db.select({ id: games.id }).from(games).limit(1)).length === 0) {
      await importCollection(db, seed.collection as CollectionGame[]);
      await db.insert(games).values(seed.wishlist as (typeof games.$inferInsert)[]);
    }
  } finally {
    client.close();
  }
  return path;
}
