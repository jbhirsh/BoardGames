// A database's deployment, checked before any read or change. A mistyped variable could point
// production at preview and migrate the wrong schema. `meta` records it once
// (scripts/db-migrate.ts).
//
// Imports nothing, so plain Node scripts can load it.

/** The deployments that have a database of their own. */
const ENVIRONMENTS = ['production', 'preview'] as const;
export type DbEnvironment = (typeof ENVIRONMENTS)[number];

export function isDbEnvironment(value: unknown): value is DbEnvironment {
  return ENVIRONMENTS.some((env) => env === value);
}

/**
 * Throws unless the database records `expected` (production or preview). Other runs need an
 * unrecorded database, so a shell holding a real URL can't change it.
 */
export function checkEnvironment(recorded: string | undefined, expected: DbEnvironment | undefined): void {
  if (expected === undefined) {
    if (recorded !== undefined) {
      throw new Error(`this is the ${recorded} database: name it to use it here (\`-- ${recorded}\`)`);
    }
    return;
  }
  if (recorded === undefined) {
    throw new Error(
      `the ${expected} database records no environment and isn't empty, so no deploy claims it: delete and recreate it in Turso, and the next deploy will`,
    );
  }
  if (recorded !== expected) {
    throw new Error(
      `a ${expected} deploy is pointed at the ${recorded} database: check TURSO_DATABASE_URL for ${expected}`,
    );
  }
}
