// Applies committed migrations (drizzle/), after checking the database fits
// this environment (api/_db/environment.ts).
//
//   npm run db:migrate             the development database (DEV_DB_PATH)
//
// Vercel's build runs it after the app builds, before going live.

import { pathToFileURL } from 'node:url';
import { checkEnvironment, isDbEnvironment, type DbEnvironment } from '../api/_db/environment.ts';
import { connection, open, recordedEnvironment, type Env } from '../api/_db/connection.ts';
import { isEmpty, recordEnvironment, runMigrations } from './db.ts';

/** What a run did, for its log line. */
export type Outcome = 'migrated' | 'claimed a new database and migrated it';

/**
 * The run's environment: VERCEL_ENV on Vercel (none for `vercel dev`),
 * else the command line's. Builds hiding system variables are refused:
 * preview and production would look alike.
 */
export function expectedEnvironment(env: Env, arg: string | undefined): DbEnvironment | undefined {
  const deploy = env.VERCEL_ENV;
  if (deploy === undefined && env.VERCEL) {
    throw new Error(
      'VERCEL is set without VERCEL_ENV: turn on "Automatically expose System Environment Variables" in the Vercel project',
    );
  }
  if (deploy === 'development') return undefined;
  const named = deploy ?? arg;
  if (named === undefined) return undefined;
  if (!isDbEnvironment(named)) throw new Error(`no database belongs to "${named}": name production or preview`);
  return named;
}

/**
 * `expectedEnvironment` plus the run's database, refusing non-main
 * production builds. `what` names the change in the refusal.
 */
export function deployTarget(env: Env, arg: string | undefined, what: string) {
  const expected = expectedEnvironment(env, arg);
  if (env.VERCEL_ENV === 'production' && env.VERCEL_GIT_COMMIT_REF !== 'main') {
    throw new Error(
      `a production build of ${env.VERCEL_GIT_COMMIT_REF ?? 'an unknown branch'}: only main's code ${what} production`,
    );
  }
  const conn = connection(env);
  if (!conn) throw new Error('no database configured: set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN), or DEV_DB_PATH');
  return { expected, conn };
}

export async function migrateDatabase(env: Env, arg: string | undefined, migrations?: string): Promise<Outcome> {
  // Production migrates only main's code, not promoted previews. Previews share one database; unmerged
  // migrations linger. No lock: rebuild a clash. Empty databases are claimed; recorded ones never. No
  // database fails (#290).
  const { expected, conn } = deployTarget(env, arg, 'migrates');
  const { db, client } = open(conn);
  try {
    // Claiming means nobody handles a database token. A botched claim is deleted and recreated in Turso.
    const recorded = await recordedEnvironment(db);
    if (recorded === undefined && env.VERCEL_ENV && expected && (await isEmpty(db))) {
      await runMigrations(db, migrations);
      await recordEnvironment(db, expected);
      return 'claimed a new database and migrated it';
    }
    checkEnvironment(recorded, expected);
    await runMigrations(db, migrations);
    return 'migrated';
  } finally {
    client.close();
  }
}

/** The command: migrates, and returns its log line. */
export async function run(env: Env, args: string[]): Promise<string> {
  return `db:migrate: ${await migrateDatabase(env, args[0])}.`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await run(process.env, process.argv.slice(2)));
}
