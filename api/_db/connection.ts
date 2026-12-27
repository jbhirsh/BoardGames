// Opening the database, for the API and scripts: Turso (TURSO_DATABASE_URL, TURSO_AUTH_TOKEN)
// or local SQLite (DEV_DB_PATH). Also reads its recorded environment.
//
// Imports nothing of the app's own: Node scripts don't resolve `./x.js` to `.ts`.

import { createClient, type Client } from '@libsql/client';
import { sql } from 'drizzle-orm';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';

export type Env = Record<string, string | undefined>;

export interface Connection {
  url: string;
  authToken?: string;
  /** The fetch the client sends with; the API's gives up on a silent database (client.ts). */
  fetch?: (request: Request) => Promise<Response>;
}

export interface Opened {
  db: LibSQLDatabase;
  client: Client;
}

/** The `meta` row (schema.ts) holding the database's environment record. */
export const ENVIRONMENT_KEY = 'environment';

/** The database the environment names, or null when it names none. */
export function connection(env: Env): Connection | null {
  if (env.TURSO_DATABASE_URL) {
    return env.TURSO_AUTH_TOKEN
      ? { url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN }
      : { url: env.TURSO_DATABASE_URL };
  }
  if (env.DEV_DB_PATH) return { url: `file:${env.DEV_DB_PATH}` };
  return null;
}

/** Opens the database; `wrap` sees the client first (the API's traces its queries, client.ts). */
export function open(conn: Connection, wrap: (client: Client) => Client = (client) => client): Opened {
  const client = wrap(createClient(conn));
  return { db: drizzle(client), client };
}

/**
 * The environment the database records, or undefined (none, or not even a
 * `meta` table yet). Plain SQL, as schema.ts is the app's own.
 */
export async function recordedEnvironment(db: LibSQLDatabase): Promise<string | undefined> {
  const tables = await db.all<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'`,
  );
  if (tables.length === 0) return undefined;
  const rows = await db.all<{ value: string }>(sql`SELECT value FROM meta WHERE key = ${ENVIRONMENT_KEY}`);
  return rows[0]?.value;
}
