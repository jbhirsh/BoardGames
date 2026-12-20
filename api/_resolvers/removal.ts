// The owner's Remove (Mutation.removeGame): a game taken off the wishlist,
// Coming Soon or the collection, imported or moved on the site, is deleted
// with everything that is its own, and nothing of it is left behind.
//
// In the database, one batch, which libSQL runs as one transaction: the
// game's rulebooks and their text, its games inside it, its votes, its
// write-up draft (`write_up_drafts`, #391), its tool ideas (`tool_ideas`),
// its cards drafted from the rulebook (`game_cards`, #517), its logged plays
// and their players (`plays`, `play_players`, #627),
// its fill-in run's row (`fill_in_runs`) and its `games` row. A
// suggestion it came from keeps its row, its game cleared and its status
// `removed`, so an emailed approve or deny link still answers that the game
// was taken off the list (the page reads only the suggestion). What
// BoardGameGeek says about it (`bgg_info`) and the owner's awards for it
// (`owner_awards`) are by BGG id, which other games share: they go only when
// no game or game inside it still has the id and no other BGG row borrows
// its honours (`honours_from`), the id the game's own row borrowed from
// included. A game removed before this deleted anything is still a row with
// status `removed`: such rows stay until the owner asks for a cleanup, and
// nothing shows or counts them.
//
// It is conditional on the game being where it was read: every statement
// before the game's own DELETE checks that the game is still there with that
// status, and the BGG ones that nothing has the id, so a double tap, or a
// game moved meanwhile, changes nothing and answers 409 with where the game
// is now. A batch, not an interactive transaction: one round trip, holding
// no lock while this function waits.
//
// Then, once that has committed, its files in the Blob store go: its box
// art, every other picture under its id (wishlist art, replaced art), its
// rulebooks' PDFs, each at the path its row named (blobFiles.ts), and the PDF
// a search left waiting for the owner's decision (`fill_in_runs.pdf_path`). A
// search still going when the game is removed writes its end under its claim
// only, finds the row gone, and deletes its own PDF (fillIn.ts). A picture or
// PDF no row names fails the next indexing run (scripts/index-files.ts), so
// one left behind matters; but the game is gone by then, so a failed delete
// still answers success, and is reported to Sentry naming the files, for the
// owner to delete by hand (index-files' refusal says how). With no store
// (`files` null: none configured, or a deployment other than production,
// api/_api.ts), the files are left for production's database, which still
// names them.

import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import {
  bggInfo,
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
import { loadGame, PLACES, type SuggestionsDeps } from './suggestions.js';

/**
 * Whether nothing still uses a BGG id, by the `column` that holds it: no
 * game or game inside one has it, and no BGG row borrows its honours.
 */
const unused = (column: AnySQLiteColumn): SQL =>
  sql`NOT EXISTS (SELECT 1 FROM ${games} WHERE ${games.bggId} = ${column})
    AND NOT EXISTS (SELECT 1 FROM ${subGames} WHERE ${subGames.bggId} = ${column})
    AND NOT EXISTS (SELECT 1 FROM ${bggInfo} AS lender WHERE lender.honours_from = ${column})`;

/** The ids among `ids` that are set: SQLite's IN never matches a NULL, so this only narrows the type for `inArray`. */
const present = (ids: (number | null)[]) => ids.filter((id): id is number => id !== null);

/** The BGG ids a game's rows name: its own and its games inside it's, and those whose honours they borrow. */
async function bggIdsOf(db: LibSQLDatabase, game: { id: string; bggId: number | null }) {
  const inside = await db.select({ bggId: subGames.bggId }).from(subGames).where(eq(subGames.gameId, game.id));
  const own = [...new Set(present([game.bggId, ...inside.map((s) => s.bggId)]))];
  const lenders = await db.select({ from: bggInfo.honoursFrom }).from(bggInfo).where(inArray(bggInfo.bggId, own));
  // Own ids stay in: one an own row's honours came from (say, a game inside the game) is kept by that row
  // until the first of these DELETEs, and is free only for the third.
  return { own, lent: present(lenders.map((r) => r.from)) };
}

/**
 * The owner removing a game from the wishlist, Coming Soon or the
 * collection (see the header): its rows in one transaction, then its files.
 */
export async function removeGame(deps: Pick<SuggestionsDeps, 'db' | 'files' | 'now'>, id: unknown): Promise<void> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const game = await loadGame(db, id, ['wanted', 'arriving', 'owned']);
  const { own, lent } = await bggIdsOf(db, game);
  const still = sql`EXISTS (SELECT 1 FROM ${games} WHERE ${games.id} = ${game.id} AND ${games.status} = ${game.status})`;
  const books = db.select({ key: rulebooks.key }).from(rulebooks).where(eq(rulebooks.gameId, game.id));
  const played = db.select({ id: plays.id }).from(plays).where(eq(plays.gameId, game.id));
  const [, removedBooks, removedSubs, , , , , , , removedRuns, , , removed] = await db.batch([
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
  const arts = [removed[0].artPath, ...removedSubs.map((s) => s.artPath)].filter(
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
  // What the game's id names in the store: its pictures, and a PDF a Find cut off before its row learned the path.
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
