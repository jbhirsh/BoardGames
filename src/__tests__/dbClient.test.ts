// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { meta } from '../../api/_db/schema';
import { testDb, type TestDb } from './helpers/testDb';

// The API's database client (api/_db/client.ts): opened once an instance. One that
// isn't this deployment's answers nothing and is sent no write.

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

  it('opens again after a failed open', async () => {
    current = await testDb();
    await current.db.insert(meta).values({ key: 'environment', value: 'preview' });
    const { database } = await load();
    await expect(database({ VERCEL_ENV: 'preview' })).rejects.toThrow('no database configured');
    const db = await database({ VERCEL_ENV: 'preview', DEV_DB_PATH: current.path });
    expect(await db.select().from(meta)).toHaveLength(1);
  });
});

describe('the gated client, before its check has answered', () => {
  /** A client that notes what reaches it, behind a check that only `pass` answers. */
  async function gated() {
    const { gatedClient } = await load();
    const sent: string[] = [];
    const note = (name: string) => () => Promise.resolve(sent.push(name));
    const target = {
      protocol: 'file',
      execute: note('execute'),
      batch: note('batch'),
      migrate: note('migrate'),
      executeMultiple: note('executeMultiple'),
      sync: note('sync'),
      close: () => 'closed',
    };
    let pass!: () => void;
    const checked = new Promise<void>((resolve) => (pass = resolve));
    const client = gatedClient(target, checked) as unknown as Record<string, (statement?: unknown) => unknown>;
    return { client, sent, pass };
  }

  it.each([
    ['one SELECT', 'execute', 'SELECT 1'],
    ['a SELECT after blank space', 'execute', { sql: ' \n select 1' }],
    ['a list of SELECTs', 'batch', ['SELECT 1', { sql: 'select 2' }]],
  ])('sends %s at once', async (_, method, statement) => {
    const { client, sent, pass } = await gated();
    const answered = client[method]!(statement);
    expect(sent).toEqual([method]);
    pass();
    await answered;
  });

  it.each([
    ['a write that holds a SELECT', 'execute', 'INSERT INTO a SELECT * FROM b'],
    ['a list with a write in it', 'batch', ['SELECT 1', 'DELETE FROM a']],
    ['a migration', 'migrate', ['SELECT 1']],
    ['a script', 'executeMultiple', 'SELECT 1'],
    ['a sync', 'sync', 'SELECT 1'],
  ])('holds %s until it passes', async (_, method, statement) => {
    const { client, sent, pass } = await gated();
    const answered = client[method]!(statement);
    expect(sent).toEqual([]);
    pass();
    await answered;
    expect(sent).toEqual([method]);
  });

  it('leaves what sends nothing as it is', async () => {
    const { client } = await gated();
    expect(client.close!()).toBe('closed');
    expect(client.protocol).toBe('file');
  });
});
