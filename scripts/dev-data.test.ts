// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { open, type Env } from '../api/_db/connection.ts';
import { games } from '../api/_db/schema.ts';
import seed from '../test-fixtures/game-room.fixture.json' with { type: 'json' };
import { prepareDevData } from './dev-data.ts';

const dir = mkdtempSync(join(tmpdir(), 'dev-data-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('prepareDevData', () => {
  it('fills an empty local database, keeps its edits, and never leaves Turso named', async () => {
    const path = join(dir, 'nested', 'dev.db');
    const env: Env = { TURSO_DATABASE_URL: 'libsql://live.turso.io', TURSO_AUTH_TOKEN: 'secret' };
    expect(await prepareDevData(env, path)).toBe(path);
    expect(env).toEqual({ DEV_DB_PATH: path });

    const { db, client } = open({ url: `file:${path}` });
    expect(await db.select().from(games)).toHaveLength(seed.collection.length + seed.wishlist.length);
    await db.update(games).set({ name: 'Renamed' }).where(eq(games.id, 'azul'));

    await prepareDevData(env, path);
    const [azul] = await db.select().from(games).where(eq(games.id, 'azul'));
    expect(azul?.name).toBe('Renamed');
    client.close();
  });
});
