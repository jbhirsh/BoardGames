// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { rulebookText } from '../../api/_db/schema';
import { openRulesText } from '../../eval/rulesDb';
import { recordEnvironment } from '../../scripts/db';
import { importCollection } from './helpers/importCollection';
import { testDb, type TestDb } from './helpers/testDb';

// How the eval opens the rules text: the preview database named by the
// environment, or a development one, read only.

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  await importCollection(
    db.db,
    (seed.collection as CollectionGame[]).filter((g) => g.id === 'azul'),
  );
  await db.db.insert(rulebookText).values({ key: 'azul', text: '[Page 1]\nTake a tile.' });
});
afterEach(() => db.close());

describe('openRulesText', () => {
  it('reads the text of the preview database the environment names, once it records preview', async () => {
    await recordEnvironment(db.db, 'preview');
    const { reader, close } = await openRulesText({
      TURSO_DATABASE_URL: `file:${db.path}`,
      TURSO_READ_TOKEN: 'ignored',
    });
    expect(await reader.texts(['azul'])).toEqual(new Map([['azul', '[Page 1]\nTake a tile.']]));
    close();
  });

  it('refuses the production database, or one that records nothing, by name', async () => {
    await recordEnvironment(db.db, 'production');
    await expect(openRulesText({ TURSO_DATABASE_URL: `file:${db.path}` })).rejects.toThrow(
      'a preview deploy is pointed at the production database',
    );
  });

  it('reads a development database named by DEV_DB_PATH, which records no environment', async () => {
    const { reader, close } = await openRulesText({ DEV_DB_PATH: db.path });
    expect(await reader.partsOf('azul')).toEqual([]);
    close();
    await recordEnvironment(db.db, 'preview');
    await expect(openRulesText({ DEV_DB_PATH: db.path })).rejects.toThrow('this is the preview database');
  });

  it('says what to set when there is no database', async () => {
    await expect(openRulesText({})).rejects.toThrow('set TURSO_DATABASE_URL and TURSO_READ_TOKEN');
  });
});
