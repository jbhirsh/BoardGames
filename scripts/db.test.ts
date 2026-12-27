// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { connection, open, recordedEnvironment } from '../api/_db/connection.ts';
import { databaseFor, isEmpty, openFor, recordEnvironment, runMigrations } from './db.ts';
import { expectedEnvironment, migrateDatabase, run as runMigrate } from './db-migrate.ts';

// Every database the scripts open, so a test can tell whether its client was closed.
const opened = vi.hoisted(() => [] as Array<{ client: { close: () => void } }>);
vi.mock('../api/_db/connection.ts', async (original) => {
  const real = await original<typeof import('../api/_db/connection.ts')>();
  return {
    ...real,
    open: (conn: Parameters<typeof real.open>[0]) => {
      const db = real.open(conn);
      vi.spyOn(db.client, 'close');
      opened.push(db);
      return db;
    },
  };
});

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
  opened.length = 0;
  vi.unstubAllEnvs();
});

/** A path for a database file nobody has opened yet. */
function freshPath() {
  const dir = mkdtempSync(join(tmpdir(), 'db-script-'));
  dirs.push(dir);
  return join(dir, 'app.db');
}

/** Opens the database at `path`, runs `fn`, and closes it. */
async function withDb<T>(path: string, fn: (db: ReturnType<typeof open>['db']) => Promise<T>): Promise<T> {
  const { db, client } = open({ url: `file:${path}` });
  try {
    return await fn(db);
  } finally {
    client.close();
  }
}

describe('connection', () => {
  it("prefers Turso's URL, with its token when set", () => {
    expect(
      connection({ TURSO_DATABASE_URL: 'libsql://x.turso.io', TURSO_AUTH_TOKEN: 't', DEV_DB_PATH: 'a.db' }),
    ).toEqual({
      url: 'libsql://x.turso.io',
      authToken: 't',
    });
    expect(connection({ TURSO_DATABASE_URL: 'libsql://x.turso.io' })).toEqual({ url: 'libsql://x.turso.io' });
  });

  it('falls back to a local file, then to nothing', () => {
    expect(connection({ DEV_DB_PATH: 'dev.db' })).toEqual({ url: 'file:dev.db' });
    expect(connection({})).toBeNull();
  });
});

describe('the environment record', () => {
  it('reads as none on a database with no tables yet, then as what was recorded', async () => {
    const path = freshPath();
    await withDb(path, async (db) => {
      expect(await recordedEnvironment(db)).toBeUndefined();
      await runMigrations(db);
      expect(await recordedEnvironment(db)).toBeUndefined();
      expect(await recordEnvironment(db, 'preview')).toBe(true);
      expect(await recordedEnvironment(db)).toBe('preview');
    });
  });

  it('is written once: the same again is a no-op, another is refused', async () => {
    await withDb(freshPath(), async (db) => {
      await runMigrations(db);
      await recordEnvironment(db, 'production');
      expect(await recordEnvironment(db, 'production')).toBe(false);
      await expect(recordEnvironment(db, 'preview')).rejects.toThrow(
        "already records production; it can't become preview",
      );
    });
  });
});

/**
 * A migrations folder holding one migration dated `when` (newer than any committed, unless told
 * otherwise), which creates table `later`.
 */
function laterMigration(when = Date.now() + 60_000, more: { when: number; tag: string }[] = []) {
  const later = mkdtempSync(join(tmpdir(), 'db-migrations-'));
  dirs.push(later);
  mkdirSync(join(later, 'meta'));
  writeFileSync(join(later, '0000_later.sql'), 'CREATE TABLE later (id integer);');
  for (const { tag } of more) writeFileSync(join(later, `${tag}.sql`), `CREATE TABLE "${tag}" (id integer);`);
  writeFileSync(
    join(later, 'meta', '_journal.json'),
    JSON.stringify({
      version: '7',
      dialect: 'sqlite',
      entries: [{ when, tag: '0000_later' }, ...more].map((entry, idx) => ({
        idx,
        version: '6',
        breakpoints: true,
        ...entry,
      })),
    }),
  );
  return later;
}

/** Whether the database at `path` has table `later`, the one laterMigration() creates. */
async function hasLater(path: string) {
  const rows = await withDb(path, (db) =>
    db.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE name = 'later'`),
  );
  return rows.length > 0;
}

/** Sets up the database at `path` as a deploy's claim would leave it: migrated, recording `env`. */
async function claimed(path: string, env: 'production' | 'preview') {
  await withDb(path, async (db) => {
    await runMigrations(db);
    await recordEnvironment(db, env);
  });
}

const MAIN_PRODUCTION = { VERCEL: '1', VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: 'main' };

describe('db:migrate', () => {
  it("is for a Vercel build's own environment, else the one named, if any", () => {
    expect(expectedEnvironment({ VERCEL: '1', VERCEL_ENV: 'production' }, 'preview')).toBe('production');
    expect(expectedEnvironment({ VERCEL_ENV: 'production' }, undefined)).toBe('production');
    expect(expectedEnvironment({ VERCEL: '1', VERCEL_ENV: 'development' }, 'preview')).toBeUndefined();
    expect(expectedEnvironment({}, 'preview')).toBe('preview');
    expect(expectedEnvironment({}, undefined)).toBeUndefined();
    expect(() => expectedEnvironment({}, 'staging')).toThrow('no database belongs to "staging"');
  });

  it("refuses a Vercel build that can't tell a preview from production", () => {
    expect(() => expectedEnvironment({ VERCEL: '1' }, undefined)).toThrow(/without VERCEL_ENV/);
  });

  it("migrates the shared preview database from any branch's preview build", async () => {
    const path = freshPath();
    await claimed(path, 'preview');
    expect(
      await runMigrate({ VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'feature', DEV_DB_PATH: path }, []),
    ).toBe('db:migrate: migrated.');
  });

  it("migrates production only from main's code, as a promoted preview is rebuilt as production", async () => {
    const path = freshPath();
    await claimed(path, 'production');
    await expect(
      migrateDatabase(
        { ...MAIN_PRODUCTION, VERCEL_GIT_COMMIT_REF: 'feature', DEV_DB_PATH: path },
        undefined,
        laterMigration(),
      ),
    ).rejects.toThrow("a production build of feature: only main's code migrates production");
    await expect(migrateDatabase({ VERCEL: '1', VERCEL_ENV: 'production' }, undefined)).rejects.toThrow(
      /unknown branch/,
    );
    expect(await hasLater(path)).toBe(false);
  });

  it('fails with no database configured, on a deploy or not', async () => {
    await expect(runMigrate(MAIN_PRODUCTION, [])).rejects.toThrow(/no database configured/);
    await expect(migrateDatabase({}, undefined)).rejects.toThrow(/no database configured/);
  });

  it('claims a brand-new, empty database for the deploy that meets it first, then migrates it', async () => {
    const path = freshPath();
    expect(await runMigrate({ ...MAIN_PRODUCTION, DEV_DB_PATH: path }, [])).toBe(
      'db:migrate: claimed a new database and migrated it.',
    );
    expect(await withDb(path, recordedEnvironment)).toBe('production');
    // From then on it's production's: a preview build is refused, and production's next build migrates.
    await expect(migrateDatabase({ VERCEL_ENV: 'preview', DEV_DB_PATH: path }, undefined)).rejects.toThrow(
      /preview deploy is pointed at the production database/,
    );
    expect(await migrateDatabase({ ...MAIN_PRODUCTION, DEV_DB_PATH: path }, undefined)).toBe('migrated');
  });

  it('never claims a database holding tables, nor from a shell', async () => {
    const path = freshPath();
    await withDb(path, (db) => db.run(sql`CREATE TABLE someone_elses (id integer)`));
    await expect(migrateDatabase({ ...MAIN_PRODUCTION, DEV_DB_PATH: path }, undefined)).rejects.toThrow(
      /records no environment/,
    );
    const fresh = freshPath();
    await expect(migrateDatabase({ DEV_DB_PATH: fresh }, 'preview')).rejects.toThrow(/records no environment/);
    expect(await withDb(fresh, recordedEnvironment)).toBeUndefined();
  });

  it('migrates the database recording the environment it runs for', async () => {
    const path = freshPath();
    await claimed(path, 'production');
    expect(await migrateDatabase({ ...MAIN_PRODUCTION, DEV_DB_PATH: path }, undefined, laterMigration())).toBe(
      'migrated',
    );
    expect(await hasLater(path)).toBe(true);
  });

  it('fails when a migration was skipped as older than one another branch already applied', async () => {
    const path = freshPath();
    await claimed(path, 'preview');
    // Older than every committed one, so Drizzle passes over it.
    await expect(
      migrateDatabase({ VERCEL_ENV: 'preview', DEV_DB_PATH: path }, undefined, laterMigration(1)),
    ).rejects.toThrow(/skipped 0000_later.*npm run db:generate/s);
    expect(await hasLater(path)).toBe(false);
  });

  it('names every skipped migration, and none that applied', async () => {
    const path = freshPath();
    await claimed(path, 'preview');
    const folder = laterMigration(undefined, [
      { when: 1, tag: '0001_old' },
      { when: 2, tag: '0002_older' },
    ]);
    await expect(migrateDatabase({ VERCEL_ENV: 'preview', DEV_DB_PATH: path }, undefined, folder)).rejects.toThrow(
      'the database skipped 0001_old, 0002_older:',
    );
  });

  it("refuses the other environment's database before changing anything", async () => {
    const path = freshPath();
    await claimed(path, 'preview');
    await expect(
      migrateDatabase({ ...MAIN_PRODUCTION, DEV_DB_PATH: path }, undefined, laterMigration()),
    ).rejects.toThrow(/production deploy is pointed at the preview database/);
    expect(await hasLater(path)).toBe(false);
  });

  it('migrates a real database from a shell only when told which one it is', async () => {
    const path = freshPath();
    await claimed(path, 'preview');
    await expect(migrateDatabase({ DEV_DB_PATH: path }, undefined, laterMigration())).rejects.toThrow(
      /this is the preview database/,
    );
    expect(await hasLater(path)).toBe(false);
    expect(await migrateDatabase({ DEV_DB_PATH: path }, 'preview', laterMigration())).toBe('migrated');
  });

  it('applies a development database its new migrations, with no record needed', async () => {
    expect(await runMigrate({ DEV_DB_PATH: freshPath() }, [])).toBe('db:migrate: migrated.');
  });
});

describe('databaseFor', () => {
  const env = { TURSO_URL: 'libsql://x', TURSO_TOKEN: 't', DEV_DB_PATH: '/tmp/dev.db' };

  it('is the one database the environment gives it, expected to record the environment named, and no other secret is read', () => {
    for (const name of ['preview', 'production'] as const) {
      expect(databaseFor(env, name)).toEqual({ expected: name, conn: { url: 'libsql://x', authToken: 't' } });
    }
    // A per-environment variable, as an earlier design had, is no database.
    expect(() => databaseFor({ TURSO_PRODUCTION_URL: 'libsql://p' }, 'production')).toThrow('TURSO_URL is not set');
  });

  it('is the development database with no name', () => {
    expect(databaseFor(env, undefined)).toEqual({ expected: undefined, conn: { url: 'file:/tmp/dev.db' } });
    expect(() => databaseFor({}, undefined)).toThrow('set DEV_DB_PATH');
  });

  it('refuses a name that is neither, and an environment with no address', () => {
    expect(() => databaseFor(env, 'staging')).toThrow('no database belongs to "staging": name production or preview');
    expect(() => databaseFor(env, '')).toThrow('no database belongs to ""');
    expect(() => databaseFor({ TURSO_TOKEN: 'p' }, 'preview')).toThrow('TURSO_URL is not set');
  });
});

describe('openFor', () => {
  it("opens the environment's database once its record matches, and refuses one that records another", async () => {
    const path = freshPath();
    const first = open({ url: `file:${path}` });
    await runMigrations(first.db);
    await recordEnvironment(first.db, 'preview');
    first.client.close();
    const env = { TURSO_URL: `file:${path}` };

    const opened = await openFor(env, 'preview');
    expect(await recordedEnvironment(opened.db)).toBe('preview');
    opened.client.close();
    await expect(openFor(env, 'production')).rejects.toThrow('a production deploy is pointed at the preview database');
    await expect(openFor({ DEV_DB_PATH: path }, undefined)).rejects.toThrow('this is the preview database');
  });
});

describe('isEmpty', () => {
  it("is true with no tables or only internal ones (underscore-named, like Drizzle's), false with any of its own", async () => {
    await withDb(freshPath(), async (db) => {
      expect(await isEmpty(db)).toBe(true);
      await db.run(sql`CREATE TABLE __drizzle_migrations (id integer)`);
      expect(await isEmpty(db)).toBe(true);
      await db.run(sql`CREATE TABLE someone_elses (id integer)`);
      expect(await isEmpty(db)).toBe(false);
    });
  });
});

describe('closing the database', () => {
  it('closes the client after a migration, and when one is refused', async () => {
    const path = freshPath();
    await claimed(path, 'preview');
    opened.length = 0;
    await migrateDatabase({ DEV_DB_PATH: path }, 'preview');
    expect(opened).toHaveLength(1);
    expect(opened[0].client.close).toHaveBeenCalledTimes(1);

    await expect(migrateDatabase({ DEV_DB_PATH: path }, undefined)).rejects.toThrow(/this is the preview database/);
    expect(opened).toHaveLength(2);
    expect(opened[1].client.close).toHaveBeenCalledTimes(1);
  });

  it('closes the client openFor opened when its record is refused, and leaves it open when it matches', async () => {
    const path = freshPath();
    await claimed(path, 'preview');
    opened.length = 0;
    const env = { TURSO_URL: `file:${path}` };
    await expect(openFor(env, 'production')).rejects.toThrow(/pointed at the preview database/);
    expect(opened[0].client.close).toHaveBeenCalledTimes(1);
    const ok = await openFor(env, 'preview');
    expect(opened[1].client.close).not.toHaveBeenCalled();
    ok.client.close();
  });
});

describe('db-migrate as a command', () => {
  const script = fileURLToPath(new URL('./db-migrate.ts', import.meta.url));

  /** Loads the script afresh as Node's entry point with `args`, as `npm run db:migrate` does, and returns what it logged. */
  async function runAsEntry(args: string[], entry = script) {
    const argv = process.argv;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    process.argv = [argv[0], entry, ...args];
    vi.resetModules();
    try {
      await import('./db-migrate.ts');
      return log.mock.calls;
    } finally {
      process.argv = argv;
      log.mockRestore();
      // Drop the copies the entry run loaded (and their mocked connection), so no later import reuses them.
      vi.resetModules();
    }
  }

  it('migrates the database and logs the line, its first argument naming the environment', async () => {
    const path = freshPath();
    await claimed(path, 'preview');
    vi.stubEnv('DEV_DB_PATH', path);
    vi.stubEnv('VERCEL', undefined);
    vi.stubEnv('VERCEL_ENV', undefined);
    expect(await runAsEntry(['preview'])).toEqual([['db:migrate: migrated.']]);
  });

  it('does nothing when it is only imported', async () => {
    expect(await runAsEntry([], fileURLToPath(new URL('./db.ts', import.meta.url)))).toEqual([]);
  });
});
