// The play log (#627), JSON. Anyone reads it, players' names included, by the owner's choice; only
// the owner changes it. No name goes in the games answer or errors, only GraphQL variables. Deleted plays aren't
// remembered, so the queue drops unsent saves on Undo. The page also drops a queued
// play refused NO_GAME or NOT_IN_COLLECTION, as it can never save.

import { desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { z } from 'zod';
import { campaignStarts, games, playPlayers, plays } from '../_db/schema.js';
import { playPlayerRow, playRow } from '../_db/validation.js';
import { ApiError } from './errors.js';
import { partReads } from './gameCards.js';
import { must } from '../../shared/must.ts';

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
  if (!result.success) throw refused(must(result.error.issues[0]).message);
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

/** The collection game found for a play, or NO_GAME or NOT_IN_COLLECTION. */
function checkedShelf<T extends { name: string; status: string }>(game: T | undefined): asserts game is T {
  if (!game || game.status === 'removed')
    throw new ApiError(404, 'That game isn’t on the site now.', { code: 'NO_GAME' });
  if (game.status !== 'owned')
    throw new ApiError(409, `${game.name} isn’t in the collection, so it can’t be logged.`, {
      code: 'NOT_IN_COLLECTION',
    });
}

const shelfRead = (db: LibSQLDatabase, id: string) =>
  db
    .select({ id: games.id, name: games.name, status: games.status, group: games.collectionGroup })
    .from(games)
    .where(eq(games.id, id));

/** INVALID_PLAY unless `part` is '' or `partReads` found it. */
function checkPart(part: string, subs: unknown[], tabs: unknown[]): void {
  if (part !== '' && subs.length === 0 && tabs.length === 0) throw refused('The game has no such part');
}

/**
 * The reads of the plays `which` picks and their players. The players are read by the same filter,
 * not a bound id per play.
 */
const playReads = (db: LibSQLDatabase, which: SQL | undefined) =>
  [
    db.select().from(plays).where(which).orderBy(desc(plays.playedOn), desc(plays.createdAt)),
    db
      .select()
      .from(playPlayers)
      .where(inArray(playPlayers.playId, db.select({ id: plays.id }).from(plays).where(which)))
      .orderBy(playPlayers.playId, playPlayers.position),
  ] as const;

/** The plays `playReads` read, with players in order. */
function answers(rows: (typeof plays.$inferSelect)[], players: (typeof playPlayers.$inferSelect)[]): PlayAnswer[] {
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
  return answers(...(await db.batch(playReads(db, eq(plays.id, id)))))[0];
}

/** The plays of one game, or of every game, newest first. */
export async function listPlays(deps: PlaysDeps, gameId?: string | null): Promise<PlayAnswer[]> {
  const db = await deps.db();
  return answers(...(await db.batch(playReads(db, gameId == null ? undefined : eq(plays.gameId, gameId)))));
}

/**
 * The log as a visitor gets it: what its pages show, so no campaign game or house rules. A count stands
 * for each save time, keeping the order.
 */
export const publicPlays = (list: PlayAnswer[]): PlayAnswer[] =>
  list.map((play, i) => ({ ...play, createdAt: list.length - i, chapter: '', houseRules: [] }));

/** When the game's campaign was last started over, or null if never. */
export async function campaignStart(deps: PlaysDeps, gameId: string): Promise<number | null> {
  const db = await deps.db();
  const [row] = await db
    .select({ startedAt: campaignStarts.startedAt })
    .from(campaignStarts)
    .where(eq(campaignStarts.gameId, gameId));
  return row?.startedAt ?? null;
}

/** Starts the game's campaign over from now, answering when. Its logged plays stay. */
export async function startCampaign(deps: PlaysDeps, gameId: string): Promise<number> {
  const db = await deps.db();
  const [game] = await shelfRead(db, gameId);
  checkedShelf(game);
  const startedAt = (deps.now ?? Date.now)();
  await db
    .insert(campaignStarts)
    .values({ gameId, startedAt })
    .onConflictDoUpdate({ target: campaignStarts.gameId, set: { startedAt } });
  return startedAt;
}

/** Saves a play once by its id, answering the one saved. */
export async function logPlay(deps: PlaysDeps, play: PlayInput): Promise<PlayAnswer> {
  const db = await deps.db();
  const now = (deps.now ?? Date.now)();
  const { row, players } = rowsOf(play, now, now);
  // Everything the checks need, in one call.
  const [rows, theirs, [game], subs, tabs] = await db.batch([
    ...playReads(db, eq(plays.id, row.id)),
    shelfRead(db, row.gameId),
    ...partReads(db, row.gameId, row.part),
  ]);
  const [saved] = answers(rows, theirs);
  if (saved) return saved;
  checkedShelf(game);
  checkWinner(game.group, players);
  checkPart(row.part, subs, tabs);
  try {
    await db.batch([db.insert(plays).values(row), db.insert(playPlayers).values(players)]);
  } catch (err) {
    // A second send that raced the first fails on the play's id, changing nothing: answer the first.
    const first = await playById(db, row.id);
    if (first) return first;
    // A game removed meanwhile fails on its foreign key: NO_GAME, so a queued play is dropped.
    checkedShelf((await shelfRead(db, row.gameId))[0]);
    throw err;
  }
  return answerOf(row, players);
}

/** Replaces a play's date, part and players. */
export async function editPlay(deps: PlaysDeps, edit: PlayEdit): Promise<PlayAnswer> {
  const db = await deps.db();
  const now = (deps.now ?? Date.now)();
  const gone = () => new ApiError(404, 'That play isn’t in the log now.', { code: 'NO_PLAY' });
  const theGame = sql`(SELECT ${plays.gameId} FROM ${plays} WHERE ${plays.id} = ${edit.id})`;
  // The game may have left the collection since, so its group is read whatever its status.
  const [rows, theirs, [game], subs, tabs] = await db.batch([
    ...playReads(db, eq(plays.id, edit.id)),
    db.select({ group: games.collectionGroup }).from(games).where(eq(games.id, theGame)),
    ...partReads(db, theGame, edit.part ?? ''),
  ]);
  const [saved] = answers(rows, theirs);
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
  checkWinner(must(game).group, players);
  checkPart(row.part, subs, tabs);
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
