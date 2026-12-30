// This deployment's Turso database, opened once and checked against its recorded environment
// (environment.ts), so a preview can't touch production's. No write is sent and no read answered
// until the check passes.
//
// Each query is a `db.query` span (#354) named by its SQL, values never read. Wrapped here, not
// in connection.ts, which scripts load without Sentry.

import * as Sentry from '@sentry/node';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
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
      if (key !== ONE && !LISTS.has(key)) return value.bind(object) as unknown;
      return (...args: unknown[]): unknown => {
        const sql = key === ONE ? statementSql(args[0]) : (args[0] as unknown[]).map(statementSql).join('; ');
        return Sentry.startSpan(querySpan(sql), (): unknown => Reflect.apply(value, object, args));
      };
    },
  });
}

/**
 * Only ends a hang. libSQL sets no limit, so a silent database would hold a request for the
 * function's 300 s.
 */
export const DB_TIMEOUT_MS = 10_000;

export const timedFetch = (request: Request) => fetch(request, { signal: AbortSignal.timeout(DB_TIMEOUT_MS) });

/** The environment a deployment's database must record: production's or preview's, none elsewhere. */
export function deployEnvironment(env: Env): DbEnvironment | undefined {
  return isDbEnvironment(env.VERCEL_ENV) ? env.VERCEL_ENV : undefined;
}

/** Every method that sends SQL: what a client may not do freely before its database is checked. */
const SENDS = new Set<PropertyKey>([ONE, ...LISTS, 'executeMultiple', 'transaction', 'sync']);

/** Whether a call only reads: one SELECT, or a list of them. */
function reads(key: PropertyKey, statement: unknown): boolean {
  if (key !== ONE && key !== 'batch') return false;
  const statements = key === ONE ? [statement] : (statement as unknown[]);
  return statements.every((one) => /^\s*select\b/i.test(statementSql(one)));
}

/**
 * The client, answering nothing until `checked` passes. A read is sent beside the check, so a cold
 * start doesn't wait twice. Anything else waits, as a write to the wrong database stays written.
 */
export function gatedClient<T extends object>(target: T, checked: Promise<void>): T {
  return new Proxy(target, {
    get(object, key) {
      const value: unknown = Reflect.get(object, key, object);
      if (typeof value !== 'function') return value;
      if (!SENDS.has(key)) return value.bind(object) as unknown;
      return async (...args: unknown[]): Promise<unknown> => {
        const send = (): Promise<unknown> => Promise.resolve(Reflect.apply(value, object, args));
        if (!reads(key, args[0])) {
          await checked;
          return send();
        }
        const sent = send();
        // A refused check outranks whatever the read met.
        sent.catch(() => {});
        await checked;
        return sent;
      };
    },
  });
}

/**
 * Opens the database the environment names and starts checking its record,
 * which every answer waits on. A database that isn't this deployment's is
 * closed again, and `refused` told. A deployment with none configured throws.
 */
function openGated(env: Env, refused: () => void): LibSQLDatabase {
  const conn = connection(env);
  if (!conn) throw new Error('no database configured: set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN)');
  let checked!: Promise<void>;
  const { db } = open({ ...conn, fetch: timedFetch }, (raw) => {
    const client = tracedClient(raw);
    checked = phase('db.check', async () =>
      checkEnvironment(await recordedEnvironment(drizzle(client)), deployEnvironment(env)),
    ).catch((err: unknown) => {
      client.close();
      refused();
      throw err;
    });
    // Whoever queries gets the refusal; nothing else is waiting for it.
    checked.catch(() => {});
    return gatedClient(client, checked);
  });
  return db;
}

let opened: Promise<LibSQLDatabase> | undefined;

/**
 * This instance's database, opened on first use and checked against its environment before it
 * answers. A failed open or a refused check starts afresh next request.
 */
export function database(env: Env = process.env): Promise<LibSQLDatabase> {
  const forget = () => {
    opened = undefined;
  };
  opened ??= phase('db-open', () => openGated(env, forget)).catch((err: unknown) => {
    forget();
    throw err;
  });
  return opened;
}
