// The owner's Remove deletes a game and all its own in one batch, then its Blob files. It is
// conditional on where it was read (else 409). Suggestions stay `removed` for old links. Older
// `removed` rows stay until the owner asks.

import type { SuggestionsDeps } from './deps.js';
import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import {
  bggInfo,
  campaignStarts,
  fillInRuns,
  gameCards,
  games,
  ownerAwards,
  playPlayers,
  plays,
  rulebooks,
  rulebookText,
  subGames,
  suggestions,
  toolIdeas,
  votes,
  writeUpDrafts,
} from '../_db/schema.js';
import { artPrefix, parseArtPath, storedRulebookPath, type FileStoreDeps } from '../_lib/blobFiles.js';
import { reportError } from '../_lib/sentry.js';
import { ApiError } from './errors.js';
import { checkedGame, gameId, PLACES } from './gameDetails.js';
import { must } from '../../shared/must.ts';

/** Whether no game or `honours_from` uses a BGG id in `column`; shared BGG data goes only then. */
const unused = (column: AnySQLiteColumn): SQL =>
  sql`NOT EXISTS (SELECT 1 FROM ${games} WHERE ${games.bggId} = ${column})
    AND NOT EXISTS (SELECT 1 FROM ${subGames} WHERE ${subGames.bggId} = ${column})
    AND NOT EXISTS (SELECT 1 FROM ${bggInfo} AS lender WHERE lender.honours_from = ${column})`;

/** The set ids among `ids`: SQLite's IN never matches NULL, so this only narrows the type. */
const present = (ids: (number | null)[]) => ids.filter((id): id is number => id !== null);

/**
 * The game `id`, its games inside, and the lenders of their BGG ids, in one call. `own` are the BGG
 * ids its rows name and `lent` those whose honours they borrow.
 */
async function readForRemoval(db: LibSQLDatabase, id: string) {
  const [[found], inside, lenders] = await db.batch([
    db.select().from(games).where(eq(games.id, id)),
    db.select({ bggId: subGames.bggId }).from(subGames).where(eq(subGames.gameId, id)),
    db
      .select({ from: bggInfo.honoursFrom })
      .from(bggInfo)
      .where(
        or(
          inArray(bggInfo.bggId, db.select({ bggId: games.bggId }).from(games).where(eq(games.id, id))),
          inArray(bggInfo.bggId, db.select({ bggId: subGames.bggId }).from(subGames).where(eq(subGames.gameId, id))),
        ),
      ),
  ]);
  const game = checkedGame(found, ['wanted', 'arriving', 'owned']);
  // Own ids stay in `lent`: one an own row borrowed from is held until the first DELETE.
  // It is free only for the third.
  const own = [...new Set(present([game.bggId, ...inside.map((s) => s.bggId)]))];
  return { game, own, lent: present(lenders.map((r) => r.from)) };
}

/**
 * The owner removes a game: rows, then files. A failed file delete still succeeds, reported.
 * Outside production files stay, as production's database names them.
 */
export async function removeGame(deps: Pick<SuggestionsDeps, 'db' | 'files' | 'now'>, id: unknown): Promise<void> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const { game, own, lent } = await readForRemoval(db, gameId(id));
  const still = sql`EXISTS (SELECT 1 FROM ${games} WHERE ${games.id} = ${game.id} AND ${games.status} = ${game.status})`;
  const books = db.select({ key: rulebooks.key }).from(rulebooks).where(eq(rulebooks.gameId, game.id));
  const played = db.select({ id: plays.id }).from(plays).where(eq(plays.gameId, game.id));
  const [, removedBooks, removedSubs, , , , , , , , removedRuns, , , removed] = await db.batch([
    db.delete(rulebookText).where(and(inArray(rulebookText.key, books), still)),
    db
      .delete(rulebooks)
      .where(and(eq(rulebooks.gameId, game.id), still))
      .returning({ key: rulebooks.key, inSite: rulebooks.inSite }),
    db
      .delete(subGames)
      .where(and(eq(subGames.gameId, game.id), still))
      .returning({ slug: subGames.slug, artPath: subGames.artPath }),
    db.delete(votes).where(and(eq(votes.gameId, game.id), still)),
    db.delete(writeUpDrafts).where(and(eq(writeUpDrafts.gameId, game.id), still)),
    db.delete(toolIdeas).where(and(eq(toolIdeas.gameId, game.id), still)),
    db.delete(gameCards).where(and(eq(gameCards.gameId, game.id), still)),
    db.delete(playPlayers).where(and(inArray(playPlayers.playId, played), still)),
    db.delete(plays).where(and(eq(plays.gameId, game.id), still)),
    db.delete(campaignStarts).where(and(eq(campaignStarts.gameId, game.id), still)),
    db
      .delete(fillInRuns)
      .where(and(eq(fillInRuns.gameId, game.id), still))
      .returning({ pdfPath: fillInRuns.pdfPath }),
    db
      .update(suggestions)
      .set({ status: 'removed', decidedAt: now() })
      .where(and(eq(suggestions.gameId, game.id), eq(suggestions.status, 'approved'), still)),
    db
      .update(suggestions)
      .set({ gameId: null })
      .where(and(eq(suggestions.gameId, game.id), still)),
    db
      .delete(games)
      .where(and(eq(games.id, game.id), eq(games.status, game.status)))
      .returning({ artPath: games.artPath }),
    // In this order: the rows the game's own lent from are free only once the game's own are gone.
    db.delete(bggInfo).where(and(inArray(bggInfo.bggId, own), unused(bggInfo.bggId))),
    db.delete(ownerAwards).where(and(inArray(ownerAwards.bggId, own), unused(ownerAwards.bggId))),
    db.delete(bggInfo).where(and(inArray(bggInfo.bggId, lent), unused(bggInfo.bggId))),
    db.delete(ownerAwards).where(and(inArray(ownerAwards.bggId, lent), unused(ownerAwards.bggId))),
  ]);
  if (removed.length === 0) {
    const [current] = await db.select({ status: games.status }).from(games).where(eq(games.id, game.id));
    throw new ApiError(
      409,
      current ? `${game.name} is ${PLACES[current.status]} now` : `${game.name} was removed just now`,
    );
  }
  // A search's PDF waiting for a decision is the game's file too.
  const waiting = removedRuns[0]?.pdfPath ?? null;
  const arts = [must(removed[0]).artPath, ...removedSubs.map((s) => s.artPath)].filter(
    (path): path is string => path !== null,
  );
  const known = [...arts, ...removedBooks.map(storedRulebookPath), ...(waiting === null ? [] : [waiting])];
  if (deps.files)
    await deleteFiles(
      deps.files,
      game,
      known,
      removedSubs.map((s) => s.slug),
    );
}

/** Whether a picture's id is the game's own or one of its sub-games' (`<game>--<slug>`). */
const ownsArt = (gameId: string, subSlugs: string[], artId: string | undefined) =>
  artId === gameId || subSlugs.some((slug) => artId === `${gameId}--${slug}`);

/**
 * Deletes a removed game's files: `known`, the paths its rows named, and
 * every other picture under its id. Never throws: what fails is reported,
 * naming the files left, as the game is gone already.
 */
async function deleteFiles(
  files: FileStoreDeps,
  game: { id: string; name: string },
  known: string[],
  subSlugs: string[],
) {
  // What the id names in the store: pictures, and a PDF a cut-off Find never recorded.
  const listed = async (prefix: string, what: string) =>
    files.list(prefix).catch(async (err: unknown) => {
      await reportError(
        `removeGame: listing a removed game’s ${what} failed`,
        new Error(
          `${game.name} (${game.id}) was removed, but its ${what} under ${prefix} couldn't be listed: any there are left in the store`,
          { cause: err },
        ),
      );
      return [];
    });
  const pictures = await listed(artPrefix(game.id), 'pictures');
  const previews = await listed(`fill-in/${game.id}/`, 'review PDFs');
  const paths = [
    ...new Set([
      ...known,
      ...pictures.filter((path) => ownsArt(game.id, subSlugs, parseArtPath(path)?.gameId)),
      ...previews,
    ]),
  ];
  if (paths.length === 0) return;
  await files.del(paths).catch((err: unknown) =>
    reportError(
      'removeGame: deleting a removed game’s files failed',
      new Error(`${game.name} (${game.id}) was removed, but its files are left in the store: ${paths.join(', ')}`, {
        cause: err,
      }),
    ),
  );
}
