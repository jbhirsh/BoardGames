// The owner's play log read back (#627): every play for the History and stats
// pages. Pick for us takes each one's day. It is a JSON POST, so the service
// worker keeps neither answer. Saves, edits and deletes go through the queue
// (context/PlayLogContext.tsx), not here. A failure resolves to the API's
// message and code, never a throw.

import { CampaignStartDocument, LastPlaysDocument, PlaysDocument, StartCampaignDocument } from '../gql/graphql';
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
      ...(houseRules.length ? { houseRules } : {}),
      players: players.map(({ name, score, won }) => ({ name, score: score ?? null, won })),
    })),
  };
}

/** When the game's campaign was last started over, in ms, or null if never. */
export async function loadCampaignStart(gameId: string, signal?: AbortSignal): Promise<Result<number | null>> {
  const result = await request(CampaignStartDocument, { gameId }, signal);
  if (!result.ok) return result;
  return { ok: true, data: result.data.campaignStart ?? null };
}

/** Starts the game's campaign over, answering when. */
export async function startCampaign(gameId: string): Promise<Result<number>> {
  const result = await request(StartCampaignDocument, { gameId });
  if (!result.ok) return result;
  return { ok: true, data: result.data.startCampaign };
}

/** Every play's game and day, without its players. */
export async function loadLastPlays(signal?: AbortSignal): Promise<Result<ShownPlay[]>> {
  const result = await request(LastPlaysDocument, {}, signal);
  if (!result.ok) return result;
  return { ok: true, data: result.data.plays.map((play) => ({ ...play, createdAt: null, players: [] })) };
}
