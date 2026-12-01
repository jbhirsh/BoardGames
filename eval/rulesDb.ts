// Opens the rules text the eval answers from (#384): the preview database's
// `rulebook_text`, read with a read-only token (GitHub secrets
// TURSO_DATABASE_URL and TURSO_READ_TOKEN), so the eval grades the text the
// last indexing run wrote there (re-run it by hand after one). The database
// must record `preview` (api/_db/environment.ts): that check only reads, so
// it works with a token that cannot write. Locally, DEV_DB_PATH names a
// development database instead.
//
// Loads only connection.ts, environment.ts and rulesText.ts, which import
// nothing of the app's own and no Sentry (the eval runs under plain Node).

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
