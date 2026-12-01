// The owner's tool ideas for a collection game (#391), through
// client/graphql.ts: the ideas the fill-in run's tools job saved, read when
// the write-up sheet opens, and one dismissed. Each is a JSON POST the API
// keeps to the owner. As writeUpApi.ts, every failure resolves to the API's
// own message, never a throw into React. The site never writes to GitHub: an
// idea is opened as an issue by a link (utils/toolIdeaIssue.ts).

import { DismissToolIdeaDocument, ToolIdeasDocument } from '../gql/graphql';
import { request } from './graphql';
import { failed, type WriteUpResult } from './writeUpApi';

/** A tool Claude suggested for a game. */
export interface ToolIdea {
  id: number;
  name: string;
  /** What it does at the table. */
  does: string;
  /** How it might be built. */
  how: string;
  /** Whether the site could build all of it, or only part. */
  possible: 'yes' | 'partly';
  /** Why it would help this game. */
  why: string;
}

/** The game's ideas the owner hasn't dismissed, in the order they were suggested. */
export async function loadIdeas(id: string, signal?: AbortSignal): Promise<WriteUpResult<ToolIdea[]>> {
  const result = await request(ToolIdeasDocument, { id }, signal);
  if (!result.ok) return failed(result);
  return {
    ok: true,
    data: result.data.toolIdeas.map(({ id: ideaId, name, does, how, possible, why }) => ({
      id: ideaId,
      name,
      does,
      how,
      possible: possible === 'yes' ? 'yes' : 'partly',
      why,
    })),
  };
}

/** Hides one of the game's ideas for good. */
export async function dismissIdea(id: string, ideaId: number): Promise<WriteUpResult<undefined>> {
  const result = await request(DismissToolIdeaDocument, { id, ideaId });
  return result.ok ? { ok: true, data: undefined } : failed(result);
}
