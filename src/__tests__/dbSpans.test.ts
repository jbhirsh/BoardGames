// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/node';
import { eq } from 'drizzle-orm';
import { statementSql, tracedClient } from '../../api/_db/client';
import { open } from '../../api/_db/connection';
import { meta } from '../../api/_db/schema';
import { initSentry } from '../../api/_lib/sentry';
import { sentryCapture } from './helpers/sentry';
import { testDb, type TestDb } from './helpers/testDb';

// The API's database client as Sentry sees it (api/_db/client.ts): each
// query a `db.query` span named by its SQL, placeholders and all, and never
// a value, whether it runs alone, in a batch or in a transaction.

const capture = sentryCapture();
let current: TestDb;

beforeAll(async () => {
  vi.stubEnv('SENTRY_DSN', 'https://key@o1.ingest.sentry.io/1');
  await initSentry({ transport: capture.transport });
  current = await testDb();
});

afterAll(async () => {
  current.close();
  await Sentry.close();
  vi.unstubAllEnvs();
});

const VALUE = 'a-value-only-the-database-holds';

describe('the traced database client', () => {
  it('sends each query by its SQL, with placeholders for its values and no values', async () => {
    const { db, client } = open({ url: `file:${current.path}` }, tracedClient);
    await Sentry.startSpan({ name: 'request', op: 'http.server' }, async () => {
      await db.insert(meta).values({ key: 'k1', value: VALUE });
      expect(await db.select().from(meta).where(eq(meta.value, VALUE))).toEqual([{ key: 'k1', value: VALUE }]);
      await db.batch([db.insert(meta).values({ key: 'k2', value: VALUE }), db.select().from(meta)]);
      await db.transaction(async (tx) => {
        await tx
          .update(meta)
          .set({ value: `${VALUE}!` })
          .where(eq(meta.key, 'k2'));
      });
      await client.execute('SELECT 1');
    });
    client.close();
    const { spans, raw } = await capture.read();
    const queries = spans.filter((s) => s.attributes['sentry.op']?.value === 'db.query');
    const names = queries.map((s) => s.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'insert into "meta" ("key", "value") values (?, ?)',
        'select "key", "value" from "meta" where "meta"."value" = ?',
        'insert into "meta" ("key", "value") values (?, ?); select "key", "value" from "meta"',
        'update "meta" set "value" = ? where "meta"."key" = ?',
        'SELECT 1',
      ]),
    );
    for (const span of queries) {
      expect(span.attributes['db.query.text']?.value).toBe(span.name);
      expect(span.attributes['db.system.name']?.value).toBe('sqlite');
    }
    expect(raw).not.toContain(VALUE);
  });

  it('opens no span outside a traced request', async () => {
    capture.clear();
    const { db, client } = open({ url: `file:${current.path}` }, tracedClient);
    await db.select().from(meta);
    client.close();
    expect((await capture.read()).spans).toEqual([]);
  });

  it.each([
    ['SELECT 1', 'SELECT 1'],
    [{ sql: 'SELECT ?', args: [VALUE] }, 'SELECT ?'],
    [['SELECT ?', [VALUE]], 'SELECT ?'],
  ])('reads the SQL of %j alone', (statement, sql) => {
    expect(statementSql(statement)).toBe(sql);
  });
});
