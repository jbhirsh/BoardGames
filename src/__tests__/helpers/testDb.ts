import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

/**
 * One migrated, empty database, held as bytes. Each test's database is a copy. Nothing stays on disk. Test files that
 * share a worker share this module, so one file's clean-up would break the next.
 */
const migrated = await (async () => {
  const { dir, path } = place();
  const { db, client } = open({ url: `file:${path}` });
  await runMigrations(db);
  client.close();
  const bytes = readFileSync(path);
  rmSync(dir, { recursive: true, force: true });
  return bytes;
})();

/**
 * A fresh, fully migrated SQLite file in a temp folder: in-memory libSQL may
 * not survive transactions. Such tests run in Node
 * (`@vitest-environment node`).
 */
export function testDb(): Promise<TestDb> {
  const { dir, path } = place();
  writeFileSync(path, migrated);
  const opened = open({ url: `file:${path}` });
  return Promise.resolve({
    ...opened,
    path,
    close: () => {
      opened.client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  });
}
