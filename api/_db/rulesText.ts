// Reads a rulebook's text for the rules assistant from `rulebook_text`
// (schema.ts, #384): the game's own and the further rulebooks the question
// names, in one query, and which further rulebooks a game has, in another.
// A question reads one to three rows, by primary key; the largest text is
// 114 KB.
//
// Plain SQL, as connection.ts's reads are: schema.ts's tables would need an
// import Node can't resolve (the eval loads this with Node, which doesn't
// resolve the API's `./x.js` imports to their `.ts` files), and the one
// type it takes from the assistant is erased. It imports no Sentry: the
// eval loads it, and the API's caller wraps each read in a span itself
// (api/_api.ts).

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
