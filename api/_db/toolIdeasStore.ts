// A game's tool ideas' rows (#391), read and written the same way by the site
// (api/_resolvers/toolIdeas.ts) and the fill-in run's tools job
// (api/_lib/toolIdeasJob.ts). Imports its siblings with their `.ts` names, as
// the script loads it under plain Node (api/tsconfig.json says why).

import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { ToolIdea } from '../_lib/toolIdeas.ts';
import { games, toolIdeas } from './schema.ts';
import { COLLECTION } from './writeUpStore.ts';

/** An idea as the owner's sheet reads it. */
export interface StoredIdea extends ToolIdea {
  id: number;
}

/** The game's ideas the owner hasn't dismissed, in the order they were saved. */
export async function liveIdeas(db: LibSQLDatabase, gameId: string): Promise<StoredIdea[]> {
  const rows = await db
    .select()
    .from(toolIdeas)
    .where(and(eq(toolIdeas.gameId, gameId), eq(toolIdeas.dismissed, false)))
    .orderBy(asc(toolIdeas.id));
  return rows.map(({ id, name, does, how, possible, why }) => ({ id, name, does, how, possible, why }));
}

/** The name of every idea given for the game, dismissed or not: what a new request must not repeat. */
export async function seenNames(db: LibSQLDatabase, gameId: string): Promise<string[]> {
  const rows = await db.select({ name: toolIdeas.name }).from(toolIdeas).where(eq(toolIdeas.gameId, gameId));
  return rows.map((row) => row.name);
}

/**
 * Saves `ideas` for the game, each only if the game is still on Coming Soon
 * or the shelf as its statement runs (it may have been removed while Claude
 * answered): one INSERT … SELECT each, in one batch. Answers how many were
 * saved.
 */
export async function saveIdeas(
  db: LibSQLDatabase,
  gameId: string,
  ideas: readonly ToolIdea[],
  createdAt: number,
): Promise<number> {
  if (ideas.length === 0) return 0;
  const [first, ...rest] = ideas.map((idea) =>
    db
      .insert(toolIdeas)
      .select(
        db
          .select({
            id: sql`NULL`.as('id'),
            gameId: games.id,
            name: sql`${idea.name}`.as('name'),
            does: sql`${idea.does}`.as('does'),
            how: sql`${idea.how}`.as('how'),
            possible: sql`${idea.possible}`.as('possible'),
            why: sql`${idea.why}`.as('why'),
            dismissed: sql`0`.as('dismissed'),
            createdAt: sql`${createdAt}`.as('created_at'),
          })
          .from(games)
          .where(and(eq(games.id, gameId), inArray(games.status, [...COLLECTION]))),
      )
      .returning({ id: toolIdeas.id }),
  );
  const saved = await db.batch([first, ...rest]);
  return saved.reduce((total, rows) => total + rows.length, 0);
}

/** Hides one of the game's ideas for good (it stays, so a later request doesn't suggest it again); false when it has no such idea. */
export async function dismissIdea(db: LibSQLDatabase, gameId: string, ideaId: number): Promise<boolean> {
  const hidden = await db
    .update(toolIdeas)
    .set({ dismissed: true })
    .where(and(eq(toolIdeas.id, ideaId), eq(toolIdeas.gameId, gameId)))
    .returning({ id: toolIdeas.id });
  return hidden.length > 0;
}
