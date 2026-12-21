// The owner's play log read back (#627), through client/graphql.ts: every
// play for the log page, and each game's latest for its pop-up line. Owner
// only, as JSON POSTs (the service worker keeps neither answer). Saves,
// edits and deletes go through the queue (context/PlayLogContext.tsx), not
// here. A failure resolves to the API's message and code, never a throw.

import { LastPlaysDocument, PlaysDocument } from '../gql/graphql';
import type { ShownPlay } from '../utils/playLog';
import { request, type Result } from './graphql';

/** A game's latest play and how many it has. */
export interface LastPlay {
  playedOn: string;
  count: number;
}

/** Every play in the log, as the server answers them (newest first). */
export async function loadPlays(signal?: AbortSignal): Promise<Result<ShownPlay[]>> {
  const result = await request(PlaysDocument, {}, signal);
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.plays.map(({ id, gameId, part, playedOn, createdAt, players }) => ({
      id,
      gameId,
      part,
      playedOn,
      createdAt,
      players: players.map(({ name, score, won }) => ({ name, score: score ?? null, won })),
    })),
  };
}

/** Each game's latest play, by its id. */
export async function loadLastPlays(signal?: AbortSignal): Promise<Result<ReadonlyMap<string, LastPlay>>> {
  const result = await request(LastPlaysDocument, {}, signal);
  if (!result.ok) return result;
  return {
    ok: true,
    data: new Map(result.data.lastPlays.map(({ gameId, playedOn, count }) => [gameId, { playedOn, count }])),
  };
}
