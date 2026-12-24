// Claude's tool ideas (#391): list undismissed and dismiss one, owner only, JSON, for coming or
// shelf games. Written only by the tools job; the site never writes to GitHub. Refusals:
// NOT_IN_COLLECTION, NO_SUCH_IDEA, FORBIDDEN, or collectionGame's.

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
