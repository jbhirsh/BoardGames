// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { bggInfo } from '../../api/_db/schema';
import { listGames } from '../../api/_resolvers/games';
import { testDb, type TestDb } from './helpers/testDb';

// drizzle/0005_container_honours_from.sql: Container's 2026 edition shows the 2007 original's honours.

const MIGRATION = readFileSync(new URL('../../drizzle/0005_container_honours_from.sql', import.meta.url), 'utf8');
const NOMINATIONS = [
  { name: 'Meeples Choice Award', year: 2007, result: 'Nominee' },
  { name: 'JoTa Best Heavy Board Game', year: 2008, result: 'Nominee' },
];

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
});
afterEach(() => db.close());

const row = (bggId: number, honours: typeof NOMINATIONS) => ({
  bggId,
  name: 'Container',
  summary: null,
  honours,
  weight: null,
  fetchedAt: 1,
});

/** Runs the migration as a deploy would, against what the database holds now. */
const migrate = () => db.client.execute(MIGRATION.replace(/^--.*$/gm, ''));

describe('the Container honours migration', () => {
  it("points the new edition's row at the original, which lends its honours to the games query", async () => {
    await db.db.insert(bggInfo).values([row(453740, []), row(26990, NOMINATIONS)]);
    await migrate();
    const [stored] = await db.db.select().from(bggInfo).where(eq(bggInfo.bggId, 453740));
    expect(stored.honoursFrom).toBe(26990);
    const { bgg } = await listGames({ db: async () => db.db });
    expect(bgg.find((b) => b.bggId === 453740)?.honours).toEqual(NOMINATIONS);
  });

  it('changes only that row, and leaves a database without Container as it was', async () => {
    await db.db.insert(bggInfo).values(row(26990, NOMINATIONS));
    await migrate();
    expect(await db.db.select().from(bggInfo)).toMatchObject([{ bggId: 26990, honoursFrom: null }]);
    await db.db.delete(bggInfo).where(eq(bggInfo.bggId, 26990));
    await migrate();
    expect(await db.db.select().from(bggInfo)).toEqual([]);
  });
});
