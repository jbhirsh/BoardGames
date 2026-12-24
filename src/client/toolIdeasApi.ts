// The owner's tool ideas (#391): read on sheet open, dismissed. Failures
// resolve to messages. The site never writes to GitHub; issues open by link
// (toolIdeaIssue.ts).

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
  /** Why it would help this game. */
  why: string;
}

/** The game's ideas the owner hasn't dismissed, in the order they were suggested. */
export async function loadIdeas(id: string, signal?: AbortSignal): Promise<WriteUpResult<ToolIdea[]>> {
  const result = await request(ToolIdeasDocument, { id }, signal);
  if (!result.ok) return failed(result);
  return {
    ok: true,
    data: result.data.toolIdeas.map(({ id: ideaId, name, does, how, why }) => ({
      id: ideaId,
      name,
      does,
      how,
      why,
    })),
  };
}

/** Hides one of the game's ideas for good. */
export async function dismissIdea(id: string, ideaId: number): Promise<WriteUpResult<undefined>> {
  const result = await request(DismissToolIdeaDocument, { id, ideaId });
  return result.ok ? { ok: true, data: undefined } : failed(result);
}
