// The game night polls' calls to the API (#291), each a typed document from
// src/gql/ sent as a JSON POST by request(): a poll's id and a voter's are
// never in a URL. The owner's createPoll is in adminApi.ts.

import {
  AddPollGameDocument,
  PollDocument,
  SearchPollGamesDocument,
  SetBallotDocument,
  type PollShownFragment,
  type SearchPollGamesQuery,
} from '../gql/graphql';
import { request, type Result } from './graphql';

export type PollData = PollShownFragment;
export type GameMatch = SearchPollGamesQuery['searchPollGames'][number];

/** The poll as `voterId` sees it. `code` NOT_FOUND means closed or a wrong link; no code, the request never got an answer. */
export async function fetchPoll(id: string, voterId: string): Promise<Result<PollData>> {
  const result = await request(PollDocument, { id, voterId });
  return result.ok ? { ok: true, data: result.data.poll } : result;
}

/** Sets this browser's whole ballot; empty picks withdraws it. */
export async function sendBallot(
  pollId: string,
  voterId: string,
  name: string,
  picks: string[],
): Promise<Result<PollData>> {
  const result = await request(SetBallotDocument, { pollId, voterId, name, picks });
  return result.ok ? { ok: true, data: result.data.setBallot } : result;
}

/** BoardGameGeek's boardgames named like `query`, at most ten. */
export async function searchPollGames(query: string): Promise<Result<GameMatch[]>> {
  const result = await request(SearchPollGamesDocument, { query });
  return result.ok ? { ok: true, data: result.data.searchPollGames } : result;
}

/** Adds a found game to the poll under the friend's first name. */
export async function addPollGame(
  pollId: string,
  voterId: string,
  name: string,
  bggId: number,
): Promise<Result<PollData>> {
  const result = await request(AddPollGameDocument, { pollId, voterId, name, bggId });
  return result.ok ? { ok: true, data: result.data.addPollGame } : result;
}
