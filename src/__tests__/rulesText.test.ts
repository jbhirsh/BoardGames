// @vitest-environment node
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { rulesTextReader } from '../../api/_db/rulesText';
import { rulebooks, rulebookText } from '../../api/_db/schema';
import { assembleRulesText, NoRulesText } from '../../api/_lib/rulesAssistant';
import { importCollection } from './helpers/importCollection';
import { testDb, type TestDb } from './helpers/testDb';

// The rules text read from a migrated database (api/_db/rulesText.ts): the
// seed's Catan and its two further rulebooks, Azul, and a game whose id
// starts with another's.

const COLLECTION = (seed.collection as CollectionGame[]).filter((g) => ['catan', 'azul', 'cranium'].includes(g.id));
const KEYS = COLLECTION.flatMap((g) => g.rulebooks.map((r) => r.key));

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  await importCollection(db.db, COLLECTION);
  await db.db.insert(rulebookText).values(KEYS.map((key) => ({ key, text: `[Page 1]\n${key} text` })));
});
afterEach(() => db.close());

describe('rulesTextReader', () => {
  it('reads the rows named, leaving out a key with none, and nothing for no keys', async () => {
    const read = rulesTextReader(db.db);
    expect(await read.texts(['azul', 'nope', 'catan'])).toEqual(
      new Map([
        ['azul', '[Page 1]\nazul text'],
        ['catan', '[Page 1]\ncatan text'],
      ]),
    );
    expect(await read.texts([])).toEqual(new Map());
  });

  it("names a game's further rulebooks by their part, in order, and only that game's", async () => {
    const read = rulesTextReader(db.db);
    const parts = KEYS.filter((k) => k.startsWith('catan.')).map((k) => k.slice('catan.'.length));
    expect(parts.length).toBeGreaterThan(0);
    expect(await read.partsOf('catan')).toEqual([...parts].sort());
    expect(await read.partsOf('azul')).toEqual([]);
    expect(await read.partsOf('cat')).toEqual([]);
  });

  it('matches a game by an exact, case-sensitive prefix: a key with a capital belongs to its own game only', async () => {
    await db.db.insert(rulebooks).values([
      { key: 'Catan.Extra', gameId: 'catan', subSlug: null, slug: 'Extra', label: 'X', position: 9 },
      { key: 'catan_x', gameId: 'catan', subSlug: null, slug: 'x', label: 'X', position: 10 },
    ]);
    await db.db.insert(rulebookText).values([
      { key: 'Catan.Extra', text: 'upper' },
      { key: 'catan_x', text: 'underscore' },
    ]);
    const read = rulesTextReader(db.db);
    expect(await read.partsOf('catan')).not.toContain('Extra');
    expect(await read.partsOf('catan')).not.toContain('x');
    expect(await read.partsOf('Catan')).toEqual(['Extra']);
    expect(await read.partsOf('catan')).toEqual(
      KEYS.filter((k) => k.startsWith('catan.'))
        .map((k) => k.slice('catan.'.length))
        .sort(),
    );
  });

  it('asks the database nothing for no keys', async () => {
    const all = vi.fn().mockRejectedValue(new Error('queried'));
    const read = rulesTextReader({ all } as unknown as LibSQLDatabase);
    expect(await read.texts([])).toEqual(new Map());
    expect(all).not.toHaveBeenCalled();
  });

  it('leaves out a key that is only the game and its dot, as it names no part', async () => {
    await db.db
      .insert(rulebooks)
      .values({ key: 'catan.', gameId: 'catan', subSlug: null, slug: '', label: 'X', position: 11 });
    await db.db.insert(rulebookText).values({ key: 'catan.', text: 'empty part' });
    const parts = await rulesTextReader(db.db).partsOf('catan');
    expect(parts).not.toContain('');
    expect(parts.length).toBeGreaterThan(0);
  });

  it('feeds the assistant: a game with text assembles, one without is NoRulesText, and a failing database is neither', async () => {
    const read = rulesTextReader(db.db);
    expect(await assembleRulesText(read, 'azul')).toBe('[Page 1]\nazul text');
    await expect(assembleRulesText(read, 'splendor')).rejects.toBeInstanceOf(NoRulesText);
    db.close();
    const failure = await assembleRulesText(read, 'azul').catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(NoRulesText);
  });
});
