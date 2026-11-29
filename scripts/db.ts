// What the database scripts share (db-migrate.ts, and the tests), beside
// opening the database (api/_db/connection.ts, which the API uses too):
// applying the migrations in drizzle/, and writing the database's
// environment record (api/_db/environment.ts says why it has one).

import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import {
  ENVIRONMENT_KEY,
  connection,
  open,
  recordedEnvironment,
  type Connection,
  type Env,
  type Opened,
} from '../api/_db/connection.ts';
import { checkEnvironment, isDbEnvironment, type DbEnvironment } from '../api/_db/environment.ts';
import { meta } from '../api/_db/schema.ts';

/** The committed migrations, beside the scripts' folder. */
const MIGRATIONS = fileURLToPath(new URL('../drizzle', import.meta.url));

/**
 * Whether the database holds no tables of its own yet (SQLite's and
 * libSQL's internal ones aside): a brand-new database, which a deploy may
 * claim for its environment.
 */
export async function isEmpty(db: LibSQLDatabase): Promise<boolean> {
  const tables = await db.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`);
  return tables.every(({ name }) => /^(sqlite_|libsql_|_)/.test(name));
}

/** Applies the migrations in `folder` the database doesn't have yet. */
export async function runMigrations(db: LibSQLDatabase, folder = MIGRATIONS): Promise<void> {
  await migrate(db, { migrationsFolder: folder });
}

/**
 * Records the database's environment, once: true when it was written, false
 * when it already held this one; a different one throws, since a database
 * changes environment only by hand.
 */
export async function recordEnvironment(db: LibSQLDatabase, env: DbEnvironment): Promise<boolean> {
  const recorded = await recordedEnvironment(db);
  if (recorded === env) return false;
  if (recorded !== undefined) {
    throw new Error(`the database already records ${recorded}; it can't become ${env} this way`);
  }
  await db.insert(meta).values({ key: ENVIRONMENT_KEY, value: env });
  return true;
}

/**
 * The database a script run by hand is for: the environment it names, whose
 * address and write token are TURSO_URL and TURSO_TOKEN: one pair, which the
 * caller sets for that environment alone (the indexing workflow picks the
 * chosen environment's secrets into them, so a run never holds the other's;
 * locally they are in .env.local). The name says which environment the
 * database must record, checked on opening. With no name, the development
 * database (DEV_DB_PATH). Any other name is refused.
 */
export function databaseFor(
  env: Env,
  name: string | undefined,
): { expected: DbEnvironment | undefined; conn: Connection } {
  if (name !== undefined && !isDbEnvironment(name))
    throw new Error(`no database belongs to "${name}": name production or preview`);
  const conn = connection(
    name === undefined
      ? { DEV_DB_PATH: env.DEV_DB_PATH }
      : { TURSO_DATABASE_URL: env.TURSO_URL, TURSO_AUTH_TOKEN: env.TURSO_TOKEN },
  );
  if (!conn) {
    throw new Error(name === undefined ? 'set DEV_DB_PATH, or name production or preview' : 'TURSO_URL is not set');
  }
  return { expected: name, conn };
}

/** The database `databaseFor` names, opened and checked to record that environment; the caller closes its client. */
export async function openFor(env: Env, name: string | undefined): Promise<Opened> {
  const { expected, conn } = databaseFor(env, name);
  const opened = open(conn);
  try {
    checkEnvironment(await recordedEnvironment(opened.db), expected);
  } catch (error) {
    opened.client.close();
    throw error;
  }
  return opened;
}
