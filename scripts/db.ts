// Shared by database scripts and tests: applying drizzle/ migrations and
// writing the environment record. See api/_db/environment.ts for why.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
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
 * Whether the database has no own tables (SQLite/libSQL internals aside),
 * so a deploy may claim it.
 */
export async function isEmpty(db: LibSQLDatabase): Promise<boolean> {
  const tables = await db.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`);
  return tables.every(({ name }) => /^(sqlite_|libsql_|_)/.test(name));
}

/**
 * Applies `folder`'s migrations, and fails if one is still missing. Drizzle silently skips one
 * dated before the newest recorded, which a shared preview database can cause. Matched by date:
 * an applied file may since have changed.
 */
export async function runMigrations(db: LibSQLDatabase, folder = MIGRATIONS): Promise<void> {
  await migrate(db, { migrationsFolder: folder });
  const rows = await db.all<{ created_at: number }>(sql`SELECT created_at FROM __drizzle_migrations`);
  const applied = new Set(rows.map((row) => Number(row.created_at)));
  const skipped = readMigrationFiles({ migrationsFolder: folder }).filter((m) => !applied.has(m.folderMillis));
  if (skipped.length === 0) return;
  const journal = JSON.parse(readFileSync(join(folder, 'meta/_journal.json'), 'utf8')) as {
    entries: { when: number; tag: string }[];
  };
  const tags = journal.entries.filter((e) => skipped.some((m) => m.folderMillis === e.when)).map((e) => e.tag);
  throw new Error(
    `the database skipped ${tags.join(', ')}: it already holds a newer migration, from another branch. ` +
      'Remove each with npx drizzle-kit drop, then run npm run db:generate again, to date it after that one',
  );
}

/**
 * Records the environment once: true if written, false if already this one.
 * A different one throws.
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
 * A hand-run script's database: the named environment, via TURSO_URL and
 * TURSO_TOKEN. One pair, so a run never holds the other's; locally in
 * .env.local. Its record is checked on open. No name means DEV_DB_PATH;
 * other names are refused.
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
