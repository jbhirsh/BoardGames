// The tools Claude suggested for a collection game (#391): Query.toolIdeas
// lists the ones the owner hasn't dismissed, and Mutation.dismissToolIdea
// hides one. Both are the owner's alone, sent as JSON, and only for a game on
// Coming Soon or in the collection (as every write-up operation is). The ideas
// are written by the fill-in run's tools job (api/_lib/toolIdeasJob.ts), never
// by the site, and a game's Remove deletes them (removal.ts). The site never
// writes to GitHub: the owner opens an idea as an issue by their own hand
// (src/utils/toolIdeaIssue.ts).
//
// Refusals: NOT_IN_COLLECTION (409) and the unknown or invalid id of
// writeUps.ts's collectionGame, and NO_SUCH_IDEA (404) for an idea the game
// doesn't have; FORBIDDEN (403, context.ts's requireAdmin) for anyone else.

import { dismissIdea, liveIdeas, type StoredIdea } from '../_db/toolIdeasStore.js';
import { ApiError } from './errors.js';
import { collectionGame, type WriteUpDeps } from './writeUps.js';

/** The game's ideas the owner hasn't dismissed, in the order they were suggested. */
export async function toolIdeas(deps: Pick<WriteUpDeps, 'db'>, id: unknown): Promise<StoredIdea[]> {
  const db = await deps.db();
  const game = await collectionGame(db, id);
  return liveIdeas(db, game.id);
}

/** Hides one of the game's ideas for good. */
export async function dismissToolIdea(deps: Pick<WriteUpDeps, 'db'>, id: unknown, ideaId: number): Promise<void> {
  const db = await deps.db();
  const game = await collectionGame(db, id);
  if (!(await dismissIdea(db, game.id, ideaId))) {
    throw new ApiError(404, `${game.name} has no such idea`, { code: 'NO_SUCH_IDEA' });
  }
}
