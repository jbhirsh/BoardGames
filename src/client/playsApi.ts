// The owner's play log read back (#627), through client/graphql.ts: every
// play for the log page. Owner only, as a JSON POST (the service worker
// keeps neither answer). Saves,
// edits and deletes go through the queue (context/PlayLogContext.tsx), not
// here. A failure resolves to the API's message and code, never a throw.

import { PlaysDocument } from '../gql/graphql';
import type { ShownPlay } from '../utils/playLog';
import { request, type Result } from './graphql';

/** Every play in the log, as the server answers them (newest first). */
export async function loadPlays(signal?: AbortSignal): Promise<Result<ShownPlay[]>> {
  const result = await request(PlaysDocument, {}, signal);
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.plays.map(({ id, gameId, part, playedOn, createdAt, chapter, houseRules, players }) => ({
      id,
      gameId,
      part,
      playedOn,
      createdAt,
      ...(chapter ? { chapter } : {}),
      ...(houseRules?.length ? { houseRules } : {}),
      players: players.map(({ name, score, won }) => ({ name, score: score ?? null, won })),
    })),
  };
}
