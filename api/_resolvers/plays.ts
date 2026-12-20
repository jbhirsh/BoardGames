// The owner's play log (#627): the plays of her collection's games, each a
// date and its players' names, totals and winners. A score pad saves its
// result the moment the win shows, and she logs a play by hand from the log
// page or a game's pop-up; she reads them on the log page, and a game's
// pop-up says when it was last played.
//
// Every operation here is the owner's alone, the reads included, and sent as
// JSON (index.ts calls requireAdmin first): the names are her friends', so
// none of it goes in the games answer, which is the same for every caller and
// kept by the service worker. The names travel only as GraphQL variables,
// which Sentry doesn't collect, and no message here repeats one.
//
// Query.plays lists the plays, newest first, of one game or of all;
// Query.lastPlays gives each game's latest date and count, for the pop-up.
// Mutation.logPlay saves a play once by its id, which the phone makes, so a
// send repeated by a retry or the offline queue answers the play already
// saved; editPlay replaces a play's date, part and players; deletePlay
// deletes one, and answers true whether or not it was still there, so an Undo
// sent twice is no error.
// Nothing remembers a deleted play, so a send of it that comes after its
// delete saves it again: the page's queue drops a play's unsent save when its
// Undo is tapped, rather than sending both.
//
// Refusals: INVALID_PLAY (400) for a play the rules below refuse; NO_GAME
// (404) for a game the site doesn't have, or no longer has; NOT_IN_COLLECTION
// (409) for one on the wishlist or Coming Soon; NO_PLAY (404) for an edit of a
// play there isn't; FORBIDDEN (403, context.ts's requireAdmin) for anyone
// else. A queued play whose game is gone (NO_GAME, NOT_IN_COLLECTION) can never
// be saved, which is how the page knows to drop it.
//
// The rules, beyond each column's (validation.ts's playRow and
// playPlayerRow): one to PLAY_PLAYERS_MAX players, at least one winner, a
// date no later than tomorrow by the server's clock (the phone's own day can
// be up to a day ahead of UTC), and a part that is the game's own (a game
// inside the box, or a rulebook tab) or '' for the game itself. A removed
// game's plays go with it (removal.ts).

import { desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { z } from 'zod';
import { games, playPlayers, plays } from '../_db/schema.js';
import { playPlayerRow, playRow } from '../_db/validation.js';
import { ApiError } from './errors.js';
import { gameHasPart } from './gameCards.js';

export interface PlaysDeps {
  db: () => Promise<LibSQLDatabase>;
  now?: () => number;
}

/** One player as a pad or the play sheet sends them. */
interface PlayerInput {
  name: string;
  score?: number | null;
  won: boolean;
}

/** A play as the page sends it; `part` left out is the game itself. */
export interface PlayInput {
  id: string;
  gameId: string;
  part?: string | null;
  playedOn: string;
  players: PlayerInput[];
}

/** An edit: the same, but a play stays a play of its game. */
export type PlayEdit = Omit<PlayInput, 'gameId'>;

/** A play as the log reads it. */
export interface PlayAnswer {
  id: string;
  gameId: string;
  part: string;
  playedOn: string;
  createdAt: number;
  players: { name: string; score: number | null; won: boolean }[];
}

/** A game's latest play and how many it has, for its pop-up. */
export interface LastPlay {
  gameId: string;
  playedOn: string;
  count: number;
}

const DAY_MS = 86_400_000;

const refused = (message: string) => new ApiError(400, message, { code: 'INVALID_PLAY' });

/** The value `schema` makes of `value`, or INVALID_PLAY with the first rule it breaks. */
function valid<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw refused(result.error.issues[0].message);
  return result.data;
}

/** The play's rows, checked, or INVALID_PLAY. */
function rowsOf(play: PlayInput, createdAt: number, now: number) {
  if (play.players.length === 0) throw refused('A play has at least one player');
  if (!play.players.some((p) => p.won)) throw refused('A play has at least one winner');
  const row = valid(playRow, {
    id: play.id,
    gameId: play.gameId,
    part: play.part,
    playedOn: play.playedOn,
    createdAt,
  });
  // The phone's day, which is at most a day ahead of the server's in any time zone: one that
  // starts more than a day from now is after tomorrow everywhere.
  if (Date.parse(`${row.playedOn}T00:00:00Z`) > now + DAY_MS) throw refused('A play can’t be dated after today');
  const players = play.players.map((p, position) =>
    valid(playPlayerRow, {
      playId: row.id,
      position,
      name: p.name.trim(),
      score: p.score,
      won: p.won,
    }),
  );
  return { row: { ...row, part: row.part ?? '' }, players };
}

/** The collection game `id` names, or NO_GAME or NOT_IN_COLLECTION. */
async function collectionGame(db: LibSQLDatabase, id: string): Promise<{ id: string; name: string }> {
  const [game] = await db
    .select({ id: games.id, name: games.name, status: games.status })
    .from(games)
    .where(eq(games.id, id));
  if (!game || game.status === 'removed')
    throw new ApiError(404, 'That game isn’t on the site now.', { code: 'NO_GAME' });
  if (game.status !== 'owned')
    throw new ApiError(409, `${game.name} isn’t in the collection, so it can’t be logged.`, {
      code: 'NOT_IN_COLLECTION',
    });
  return game;
}

/** INVALID_PLAY unless `part` is '' or one of the game's parts. */
async function checkPart(db: LibSQLDatabase, gameId: string, part: string): Promise<void> {
  if (part !== '' && !(await gameHasPart(db, gameId, part))) throw refused('The game has no such part');
}

/**
 * The plays `rows` are, each with its players in order. `which` is the filter
 * the rows were read by, so the players are read by the same one rather than
 * by a bound id for every play.
 */
async function answers(
  db: LibSQLDatabase,
  rows: (typeof plays.$inferSelect)[],
  which: SQL | undefined,
): Promise<PlayAnswer[]> {
  const players = await db
    .select()
    .from(playPlayers)
    .where(inArray(playPlayers.playId, db.select({ id: plays.id }).from(plays).where(which)))
    .orderBy(playPlayers.playId, playPlayers.position);
  const byPlay = new Map<string, PlayAnswer['players']>();
  for (const p of players) {
    const list = byPlay.get(p.playId) ?? [];
    list.push({ name: p.name, score: p.score, won: p.won });
    byPlay.set(p.playId, list);
  }
  return rows.map((r) => ({ ...r, players: byPlay.get(r.id) ?? [] }));
}

/** The play its checked rows make, as the log reads it. */
const answerOf = (
  row: ReturnType<typeof rowsOf>['row'],
  players: ReturnType<typeof rowsOf>['players'],
): PlayAnswer => ({
  id: row.id,
  gameId: row.gameId,
  part: row.part,
  playedOn: row.playedOn,
  createdAt: row.createdAt,
  players: players.map((p) => ({ name: p.name, score: p.score ?? null, won: p.won })),
});

/** One play by its id, or undefined. */
async function playById(db: LibSQLDatabase, id: string): Promise<PlayAnswer | undefined> {
  const which = eq(plays.id, id);
  return (await answers(db, await db.select().from(plays).where(which), which))[0];
}

/** The plays of one game, or of every game, newest first. */
export async function listPlays(deps: PlaysDeps, gameId?: string | null): Promise<PlayAnswer[]> {
  const db = await deps.db();
  const which = gameId == null ? undefined : eq(plays.gameId, gameId);
  const rows = await db.select().from(plays).where(which).orderBy(desc(plays.playedOn), desc(plays.createdAt));
  return answers(db, rows, which);
}

/** Each game's latest play and count. */
export async function lastPlays(deps: PlaysDeps): Promise<LastPlay[]> {
  const db = await deps.db();
  return db
    .select({
      gameId: plays.gameId,
      playedOn: sql<string>`max(${plays.playedOn})`,
      count: sql<number>`count(*)`,
    })
    .from(plays)
    .groupBy(plays.gameId);
}

/** Saves a play once by its id, answering the one saved. */
export async function logPlay(deps: PlaysDeps, play: PlayInput): Promise<PlayAnswer> {
  const db = await deps.db();
  const now = (deps.now ?? Date.now)();
  const { row, players } = rowsOf(play, now, now);
  const saved = await playById(db, row.id);
  if (saved) return saved;
  await collectionGame(db, row.gameId);
  await checkPart(db, row.gameId, row.part);
  try {
    await db.batch([db.insert(plays).values(row), db.insert(playPlayers).values(players)]);
  } catch (err) {
    // A second send that raced the first fails on the play's id, changing nothing: answer the first.
    const first = await playById(db, row.id);
    if (first) return first;
    // A game removed meanwhile fails on its foreign key: NO_GAME, so a queued play is dropped.
    await collectionGame(db, row.gameId);
    throw err;
  }
  return answerOf(row, players);
}

/** Replaces a play's date, part and players. */
export async function editPlay(deps: PlaysDeps, edit: PlayEdit): Promise<PlayAnswer> {
  const db = await deps.db();
  const now = (deps.now ?? Date.now)();
  const gone = () => new ApiError(404, 'That play isn’t in the log now.', { code: 'NO_PLAY' });
  const saved = await playById(db, edit.id);
  if (!saved) throw gone();
  const { row, players } = rowsOf({ ...edit, gameId: saved.gameId }, saved.createdAt, now);
  await checkPart(db, saved.gameId, row.part);
  try {
    await db.batch([
      db.update(plays).set({ part: row.part, playedOn: row.playedOn }).where(eq(plays.id, row.id)),
      db.delete(playPlayers).where(eq(playPlayers.playId, row.id)),
      db.insert(playPlayers).values(players),
    ]);
  } catch (err) {
    // Deleted meanwhile: the players' insert fails on the foreign key, and nothing changed.
    throw (await playById(db, row.id)) ? err : gone();
  }
  return answerOf(row, players);
}

/** Deletes a play and its players; true whether or not it was still there. */
export async function deletePlay(deps: PlaysDeps, id: string): Promise<boolean> {
  const db = await deps.db();
  await db.batch([db.delete(playPlayers).where(eq(playPlayers.playId, id)), db.delete(plays).where(eq(plays.id, id))]);
  return true;
}
