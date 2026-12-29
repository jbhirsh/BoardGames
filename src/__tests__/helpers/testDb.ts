import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { open, type Opened } from '../../../api/_db/connection.ts';
import { runMigrations } from '../../../scripts/db.ts';

export interface TestDb extends Opened {
  /** The database's file, for a test that opens it again as a script would. */
  path: string;
  /** Closes the client and deletes the file. */
  close: () => void;
}

/** A temp folder for one database, and the database's path in it. */
function place() {
  const dir = mkdtempSync(join(tmpdir(), 'db-'));
  return { dir, path: join(dir, 'test.db') };
}

/** One migrated, empty database for each test file. Its tests' databases are copies. */
const migrated = await (async () => {
  const { dir, path } = place();
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const { db, client } = open({ url: `file:${path}` });
  await runMigrations(db);
  client.close();
  return path;
})();

/**
 * A fresh, fully migrated SQLite file in a temp folder: in-memory libSQL may
 * not survive transactions. Such tests run in Node
 * (`@vitest-environment node`).
 */
export async function testDb(): Promise<TestDb> {
  const { dir, path } = place();
  copyFileSync(migrated, path);
  const opened = open({ url: `file:${path}` });
  return {
    ...opened,
    path,
    close: () => {
      opened.client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
