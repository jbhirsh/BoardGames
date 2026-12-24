// Opens the eval's rules text (#384): preview's `rulebook_text`, via a
// read-only token. The eval grades the last indexing run's text, so
// re-index by hand after changes. Locally, DEV_DB_PATH names a development
// database.
//
// Of the app it loads only connection.ts, environment.ts and rulesText.ts,
// with no Sentry, since the eval runs under plain Node.

import { connection, open, recordedEnvironment, type Env } from '../api/_db/connection.ts';
import { checkEnvironment } from '../api/_db/environment.ts';
import { rulesTextReader } from '../api/_db/rulesText.ts';
import type { RulesTextReader } from '../api/_lib/rulesAssistant.ts';

/** The rules text, and how to let go of the connection to it. */
export interface OpenedRulesText {
  reader: RulesTextReader;
  close: () => void;
}

/** Opens the database the environment names, checking it is the preview one, and reads the rules text from it. */
export async function openRulesText(env: Env): Promise<OpenedRulesText> {
  // The token is in GitHub secrets TURSO_DATABASE_URL and TURSO_READ_TOKEN. The database must record
  // `preview` (api/_db/environment.ts). That check only reads, so a read-only token works.
  const conn = connection({
    TURSO_DATABASE_URL: env.TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN: env.TURSO_READ_TOKEN,
    DEV_DB_PATH: env.DEV_DB_PATH,
  });
  if (!conn) {
    throw new Error(
      'The eval reads the rules text from the preview database: set TURSO_DATABASE_URL and TURSO_READ_TOKEN (a read-only token), or DEV_DB_PATH for a development database.',
    );
  }
  const { db, client } = open(conn);
  try {
    checkEnvironment(await recordedEnvironment(db), env.TURSO_DATABASE_URL ? 'preview' : undefined);
  } catch (error) {
    client.close();
    throw error;
  }
  return { reader: rulesTextReader(db), close: () => client.close() };
}
