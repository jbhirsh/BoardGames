// The owner's play log (#627), owner only, reads included, JSON. Names are friends', so
// none goes in the games answer or errors, only GraphQL variables. Deleted plays aren't
// remembered, so the queue drops unsent saves on Undo. The page also drops a queued
// play refused NO_GAME or NOT_IN_COLLECTION, as it can never save.

import { desc, eq, inArray, type SQL } from 'drizzle-orm';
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
  /** Left out, a new play has none and an edit keeps the play's own. */
  chapter?: string | null;
  houseRules?: string[] | null;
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
  chapter: string;
  houseRules: string[];
  players: { name: string; score: number | null; won: boolean }[];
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
  const row = valid(playRow, {
    id: play.id,
    gameId: play.gameId,
    part: play.part,
    playedOn: play.playedOn,
    createdAt,
    chapter: play.chapter,
    houseRules: play.houseRules,
  });
  // The phone's day is at most a day ahead of the server's in any zone.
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
  return {
    row: { ...row, part: row.part ?? '', chapter: row.chapter ?? '', houseRules: row.houseRules ?? [] },
    players,
  };
}

/** INVALID_PLAY for a play nobody won, unless the game is co-op, which its players can lose. */
function checkWinner(group: string | null | undefined, players: readonly { won: boolean }[]): void {
  if (group !== 'coop' && !players.some((p) => p.won)) throw refused('A play has at least one winner');
}

/** The collection game `id` names, or NO_GAME or NOT_IN_COLLECTION. */
async function collectionGame(
  db: LibSQLDatabase,
  id: string,
): Promise<{ id: string; name: string; group: string | null }> {
  const [game] = await db
    .select({ id: games.id, name: games.name, status: games.status, group: games.collectionGroup })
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

/** The plays of `rows` with players in order, read by the same filter `which`, not a bound id per play. */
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
  chapter: row.chapter,
  houseRules: row.houseRules,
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

/** Saves a play once by its id, answering the one saved. */
export async function logPlay(deps: PlaysDeps, play: PlayInput): Promise<PlayAnswer> {
  const db = await deps.db();
  const now = (deps.now ?? Date.now)();
  const { row, players } = rowsOf(play, now, now);
  const saved = await playById(db, row.id);
  if (saved) return saved;
  const game = await collectionGame(db, row.gameId);
  checkWinner(game.group, players);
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
  const { row, players } = rowsOf(
    {
      ...edit,
      gameId: saved.gameId,
      chapter: edit.chapter ?? saved.chapter,
      houseRules: edit.houseRules ?? saved.houseRules,
    },
    saved.createdAt,
    now,
  );
  // The game may have left the collection since, so its group is read whatever its status.
  const [game] = await db.select({ group: games.collectionGroup }).from(games).where(eq(games.id, saved.gameId));
  checkWinner(game.group, players);
  await checkPart(db, saved.gameId, row.part);
  try {
    await db.batch([
      db
        .update(plays)
        .set({ part: row.part, playedOn: row.playedOn, chapter: row.chapter, houseRules: row.houseRules })
        .where(eq(plays.id, row.id)),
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
