// The API's database: this deployment's Turso database (connection.ts),
// opened once per function instance and checked before its first use
// against the environment it records (environment.ts), so a preview pointed
// at production's database, or the other way round, reads and writes
// nothing there. Sign-in (api/_auth.ts) is its first user; #290's part 2b
// reads the app's tables through it too.
//
// Each query is a `db.query` span (#354), named by its SQL as drizzle
// writes it, with `?` for every value: the values themselves are never
// read. Wrapped here, not in connection.ts, which the build's scripts load
// with plain Node, and they never import Sentry.

import * as Sentry from '@sentry/node';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { connection, open, recordedEnvironment, type Env } from './connection.js';
import { checkEnvironment, isDbEnvironment, type DbEnvironment } from './environment.js';
import { phase } from '../_lib/timing.js';

/** The methods that send SQL as drizzle calls them: one statement, or a list of them. */
const ONE = 'execute';
const LISTS = new Set<PropertyKey>(['batch', 'migrate']);

/** A statement's SQL, as libSQL takes one: a string, `{ sql, args }`, or in a list `[sql, args]`. */
export function statementSql(statement: unknown): string {
  if (typeof statement === 'string') return statement;
  if (Array.isArray(statement)) return String(statement[0]);
  return (statement as { sql: string }).sql;
}

/** A query's span: its SQL, placeholders and all, and never its values. */
const querySpan = (sql: string) => ({
  name: sql,
  op: 'db.query',
  onlyIfParent: true,
  attributes: { 'db.system.name': 'sqlite', 'db.query.text': sql },
});

/** The client, or a transaction it opened, with each query, or each list of them, in a span. */
export function tracedClient<T extends object>(target: T): T {
  return new Proxy(target, {
    get(object, key) {
      const value: unknown = Reflect.get(object, key, object);
      if (typeof value !== 'function') return value;
      if (key === 'transaction') {
        return async (...args: unknown[]) => {
          const transaction: object = await (Reflect.apply(value, object, args) as Promise<object>);
          return tracedClient(transaction);
        };
      }
      if (key !== ONE && !LISTS.has(key)) return value.bind(object);
      return (...args: unknown[]): unknown => {
        const sql = key === ONE ? statementSql(args[0]) : (args[0] as unknown[]).map(statementSql).join('; ');
        return Sentry.startSpan(querySpan(sql), (): unknown => Reflect.apply(value, object, args));
      };
    },
  });
}

/** The environment a deployment's database must record: production's or preview's, none elsewhere. */
export function deployEnvironment(env: Env): DbEnvironment | undefined {
  return isDbEnvironment(env.VERCEL_ENV) ? env.VERCEL_ENV : undefined;
}

/**
 * Opens the database the environment names and checks its record. A
 * database that isn't this deployment's is closed again and refused, as is
 * a deployment with no database configured.
 */
export async function openChecked(env: Env): Promise<LibSQLDatabase> {
  const conn = connection(env);
  if (!conn) throw new Error('no database configured: set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN)');
  const { db, client } = open(conn, tracedClient);
  try {
    await phase('db.check', async () => checkEnvironment(await recordedEnvironment(db), deployEnvironment(env)));
  } catch (err) {
    client.close();
    throw err;
  }
  return db;
}

let opened: Promise<LibSQLDatabase> | undefined;

/**
 * This instance's database, opened and checked on first use. One that
 * couldn't be opened or was refused is tried afresh by the next request,
 * so a database briefly out of reach doesn't take the instance down with it.
 */
export function database(env: Env = process.env): Promise<LibSQLDatabase> {
  opened ??= phase('db-open', () => openChecked(env)).catch((err: unknown) => {
    opened = undefined;
    throw err;
  });
  return opened;
}
