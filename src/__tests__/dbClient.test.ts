// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { meta } from '../../api/_db/schema';
import { testDb, type TestDb } from './helpers/testDb';

// The API's database client (api/_db/client.ts): opened once an instance,
// and refused before any query when it isn't this deployment's.

const opened = vi.hoisted(() => ({
  clients: [] as { close: () => void; closed?: boolean }[],
  sent: [] as string[],
}));
vi.mock('@libsql/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@libsql/client')>();
  return {
    ...actual,
    createClient: (...args: Parameters<typeof actual.createClient>) => {
      const client = actual.createClient(...args);
      const close = client.close.bind(client);
      client.close = () => {
        (client as unknown as { closed: boolean }).closed = true;
        close();
      };
      const note = (statement: unknown) =>
        opened.sent.push(typeof statement === 'string' ? statement : (statement as { sql: string }).sql);
      const execute = client.execute.bind(client) as (...a: unknown[]) => ReturnType<typeof client.execute>;
      client.execute = ((...a: unknown[]) => (note(a[0]), execute(...a))) as typeof client.execute;
      const batch = client.batch.bind(client);
      client.batch = (statements, mode) => (statements.forEach(note), batch(statements, mode));
      opened.clients.push(client as never);
      return client;
    },
  };
});

let current: TestDb | undefined;
afterEach(() => {
  current?.close();
  current = undefined;
  vi.resetModules();
});

const load = () => import('../../api/_db/client');

/** The refusal behind a failed query: drizzle wraps what a client throws as its cause. */
const why = (query: PromiseLike<unknown>) =>
  Promise.resolve(query).then(
    () => 'answered',
    (err: Error) => String((err.cause as Error | undefined)?.message ?? err.message),
  );

describe('the API database client', () => {
  it("opens the deployment's database once, and checks it belongs here", async () => {
    current = await testDb();
    await current.db.insert(meta).values({ key: 'environment', value: 'preview' });
    const { database, deployEnvironment } = await load();
    const env = { VERCEL_ENV: 'preview', DEV_DB_PATH: current.path };
    const db = await database(env);
    expect(await database(env)).toBe(db);
    expect(await db.select().from(meta)).toEqual([{ key: 'environment', value: 'preview' }]);
    expect(deployEnvironment({ VERCEL_ENV: 'production' })).toBe('production');
    expect(deployEnvironment({ VERCEL_ENV: 'development' })).toBeUndefined();
    expect(deployEnvironment({})).toBeUndefined();
  });

  it('times its first open and its check as phases of the request that opened it, and only that', async () => {
    current = await testDb();
    await current.db.insert(meta).values({ key: 'environment', value: 'preview' });
    const { database } = await load();
    const { timeRequest } = await import('../../api/_lib/timing');
    const env = { VERCEL_ENV: 'preview', DEV_DB_PATH: current.path };
    const first = await timeRequest(async (read) => {
      await (await database(env)).select().from(meta);
      await database(env);
      return read();
    });
    const later = await timeRequest(async (read) => {
      await database(env);
      return read();
    });
    expect(first.phases.map((p) => p.name)).toEqual(['db-open', 'db.check']);
    expect(later.phases).toEqual([]);
  });

  it('sends a first read beside the check, and answers it once the check passes', async () => {
    current = await testDb();
    await current.db.insert(meta).values({ key: 'environment', value: 'preview' });
    const { database } = await load();
    opened.sent.length = 0;
    const db = await database({ VERCEL_ENV: 'preview', DEV_DB_PATH: current.path });
    await db.select().from(meta);
    // The read left before the check's second statement did: it didn't wait for the answer.
    expect(opened.sent.findIndex((sql) => sql.startsWith('select'))).toBeLessThan(
      opened.sent.findIndex((sql) => sql.startsWith('SELECT value FROM meta')),
    );
  });

  it("answers nothing from another environment's database and sends it no write, then tries afresh", async () => {
    current = await testDb();
    await current.db.insert(meta).values({ key: 'environment', value: 'production' });
    const { database } = await load();
    const env = { VERCEL_ENV: 'preview', DEV_DB_PATH: current.path };
    const refusal = 'a preview deploy is pointed at the production database';
    opened.sent.length = 0;
    const db = await database(env);
    expect(await why(db.select().from(meta))).toContain(refusal);
    const again = await database(env);
    expect(await why(again.insert(meta).values({ key: 'x', value: 'y' }))).toContain(refusal);
    expect(await why(again.batch([again.insert(meta).values({ key: 'x', value: 'y' })]))).toContain(refusal);
    expect(await why((await database(env)).transaction(async (tx) => tx.delete(meta)))).toContain(refusal);
    expect(opened.sent.filter((sql) => /^(insert|delete|update)/i.test(sql))).toEqual([]);
    expect(await current.db.select().from(meta)).toEqual([{ key: 'environment', value: 'production' }]);
    const right = await database({ VERCEL_ENV: 'production', DEV_DB_PATH: current.path });
    await expect(right.select().from(meta)).resolves.toHaveLength(1);
  });

  it('closes the connection of a database it refuses', async () => {
    current = await testDb();
    await current.db.insert(meta).values({ key: 'environment', value: 'production' });
    const { database } = await load();
    opened.clients.length = 0;
    const db = await database({ VERCEL_ENV: 'preview', DEV_DB_PATH: current.path });
    expect(await why(db.select().from(meta))).toContain('production');
    expect(opened.clients.map((c) => c.closed)).toEqual([true]);
  });

  it("refuses a real database's record where no deployment is named, and a deploy with none configured", async () => {
    current = await testDb();
    await current.db.insert(meta).values({ key: 'environment', value: 'production' });
    const { database } = await load();
    const db = await database({ DEV_DB_PATH: current.path });
    expect(await why(db.select().from(meta))).toContain('this is the production database');
    vi.resetModules();
    const fresh = await load();
    await expect(fresh.database({ VERCEL_ENV: 'preview' })).rejects.toThrow('no database configured');
  });
});
