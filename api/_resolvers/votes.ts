// Anonymous wishlist voting: one `votes` row per game and browser id. A vote's game is checked
// again as written (else 404); reads aren't filtered. Both are rate limited per IP.

import { must } from '../../shared/must.ts';
import { and, count, eq, exists, inArray, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { SLUG_RE } from '../_lib/slug.js';
import { ANON_RE, parseIdList, optionalAnonId } from '../_lib/ids.js';
import { games, votes } from '../_db/schema.js';
import { ApiError } from './errors.js';

export interface Votes {
  counts: Array<{ id: string; count: number }>;
  myVotes: string[];
}

/** The vote counts for `ids`, and which of them `anonId` (ignored when malformed) voted for. */
export async function readVotes(db: LibSQLDatabase, rawIds: readonly string[], rawAnonId: unknown): Promise<Votes> {
  const parsed = parseIdList(rawIds);
  if (!parsed.ok) throw new ApiError(400, parsed.error);
  const ids = [...new Set(parsed.ids)];
  const anonId = optionalAnonId(rawAnonId);
  // `mine` compares against '', which no browser id is, when there is none.
  const counted = await db
    .select({ id: votes.gameId, count: count(), mine: sql<number>`max(${votes.anonId} = ${anonId ?? ''})` })
    .from(votes)
    .where(inArray(votes.gameId, ids))
    .groupBy(votes.gameId);
  const of = new Map(counted.map((c) => [c.id, c]));
  return {
    counts: ids.map((id) => ({ id, count: of.get(id)?.count ?? 0 })),
    myVotes: ids.filter((id) => of.get(id)?.mine),
  };
}

export interface VoteInput {
  itemId: unknown;
  anonId: unknown;
  vote: unknown;
}

/** Adds (1) or takes back (0) one browser's vote, answering the game's new count. */
export async function castVote(
  db: LibSQLDatabase,
  { itemId, anonId, vote }: VoteInput,
): Promise<{ itemId: string; count: number; myVote: 0 | 1 }> {
  if (typeof itemId !== 'string' || !SLUG_RE.test(itemId)) throw new ApiError(400, 'invalid itemId');
  if (typeof anonId !== 'string' || !ANON_RE.test(anonId)) throw new ApiError(400, 'invalid anonId');
  if (vote !== 0 && vote !== 1) throw new ApiError(400, 'vote must be 0 or 1');
  const wanted = and(eq(games.id, itemId), eq(games.status, 'wanted'));
  const listed = db.select({ id: games.id }).from(games).where(wanted);
  // Written only while still on the wishlist, else a 404, not a broken foreign key.
  const onList = db
    .select({ gameId: sql<string>`${itemId}`.as('game_id'), anonId: sql<string>`${anonId}`.as('anon_id') })
    .from(games)
    .where(wanted);
  const write =
    vote === 1
      ? db.insert(votes).select(onList).onConflictDoNothing()
      : db.delete(votes).where(and(eq(votes.gameId, itemId), eq(votes.anonId, anonId), exists(listed)));
  // One batch, so one call: the write, whether the game is on the list, and its new count.
  const [, [game], [counted]] = await db.batch([
    write,
    listed,
    db.select({ n: count() }).from(votes).where(eq(votes.gameId, itemId)),
  ]);
  if (!game) throw new ApiError(404, 'unknown itemId');
  return { itemId, count: must(counted).n, myVote: vote };
}
