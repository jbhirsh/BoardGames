import { mkdtempSync, rmSync } from 'node:fs';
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

/**
 * A fresh, fully migrated SQLite file in a temp folder: in-memory libSQL may
 * not survive transactions. Such tests run in Node
 * (`@vitest-environment node`).
 */
export async function testDb(): Promise<TestDb> {
  const dir = mkdtempSync(join(tmpdir(), 'db-'));
  const path = join(dir, 'test.db');
  const opened = open({ url: `file:${path}` });
  await runMigrations(opened.db);
  return {
    ...opened,
    path,
    close: () => {
      opened.client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
