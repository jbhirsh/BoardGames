// Reads rulebook text for the assistant from `rulebook_text` (#384), by primary key; the largest
// is 114 KB.
//
// Plain SQL, so the eval, which loads this under Node, doesn't need schema.ts. No Sentry here: api/_api.ts wraps each read in a span.

import { sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { RulesTextReader } from '../_lib/rulesAssistant.js';

/** The rules text in `db`, read as the assistant takes it. */
export function rulesTextReader(db: LibSQLDatabase): RulesTextReader {
  return {
    async texts(keys) {
      if (keys.length === 0) return new Map();
      const rows = await db.all<{ key: string; text: string }>(
        sql`SELECT key, text FROM rulebook_text WHERE key IN (${sql.join(
          keys.map((key) => sql`${key}`),
          sql`, `,
        )})`,
      );
      return new Map(rows.map((row) => [row.key, row.text]));
    },
    async partsOf(slug) {
      // An exact, case-sensitive prefix: LIKE ignores case and takes % and _ as
      // wildcards, and a key may hold capitals.
      const prefix = `${slug}.`;
      const rows = await db.all<{ key: string }>(
        sql`SELECT key FROM rulebook_text WHERE substr(key, 1, ${prefix.length}) = ${prefix} ORDER BY key`,
      );
      return rows.map((row) => row.key.slice(prefix.length)).filter((part) => part !== '');
    },
  };
}
