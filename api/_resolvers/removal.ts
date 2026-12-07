// The owner's Remove (Mutation.removeGame): a game taken off the wishlist,
// Coming Soon or the collection, imported or moved on the site, is deleted
// with everything that is its own, and nothing of it is left behind.
//
// In the database, one batch, which libSQL runs as one transaction: the
// game's rulebooks and their text, its games inside it, its votes, its
// write-up draft (`write_up_drafts`, #391), its tool ideas (`tool_ideas`),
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
// Then, once that has committed, its fill-in run, if one was going, is
// cancelled in GitHub (best effort: the game is gone by then, so a failed
// cancel still answers success, and is reported to Sentry naming the run, for
// the owner to cancel by hand), and its files in the Blob store go: its box
// art, every other picture under its id (wishlist art, replaced art), and its
// rulebooks' PDFs, each at the path its row named (blobFiles.ts). A picture or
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
  games,
  ownerAwards,
  rulebooks,
  rulebookText,
  subGames,
  suggestions,
  toolIdeas,
  votes,
  writeUpDrafts,
} from '../_db/schema.js';
import { artPrefix, parseArtPath, storedRulebookPath, type FileStoreDeps } from '../_lib/blobFiles.js';
import { runUrl, type GithubDeps } from '../_lib/github.js';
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

/** The BGG ids a game's rows name: its own and its games inside it's, and those whose honours they borrow. */
async function bggIdsOf(db: LibSQLDatabase, game: { id: string; bggId: number | null }) {
  const inside = await db.select({ bggId: subGames.bggId }).from(subGames).where(eq(subGames.gameId, game.id));
  const own = [...new Set([game.bggId, ...inside.map((s) => s.bggId)].filter((id): id is number => id !== null))];
  const lenders =
    own.length === 0
      ? []
      : await db.select({ from: bggInfo.honoursFrom }).from(bggInfo).where(inArray(bggInfo.bggId, own));
  // Own ids stay in: one an own row's honours came from (say, a game inside the game) is kept by that row
  // until the first of these DELETEs, and is free only for the third.
  const lent = lenders.flatMap((r) => (r.from === null ? [] : [r.from]));
  return { own, lent };
}

/**
 * The owner removing a game from the wishlist, Coming Soon or the
 * collection (see the header): its rows in one transaction, then its files.
 */
export async function removeGame(
  deps: Pick<SuggestionsDeps, 'db' | 'files' | 'now' | 'runs'>,
  id: unknown,
): Promise<void> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const game = await loadGame(db, id, ['wanted', 'arriving', 'owned']);
  const { own, lent } = await bggIdsOf(db, game);
  const still = sql`EXISTS (SELECT 1 FROM ${games} WHERE ${games.id} = ${game.id} AND ${games.status} = ${game.status})`;
  const books = db.select({ key: rulebooks.key }).from(rulebooks).where(eq(rulebooks.gameId, game.id));
  const [, removedBooks, , , , , removedRuns, , , removed] = await db.batch([
    db.delete(rulebookText).where(and(inArray(rulebookText.key, books), still)),
    db
      .delete(rulebooks)
      .where(and(eq(rulebooks.gameId, game.id), still))
      .returning({ key: rulebooks.key, inSite: rulebooks.inSite }),
    db.delete(subGames).where(and(eq(subGames.gameId, game.id), still)),
    db.delete(votes).where(and(eq(votes.gameId, game.id), still)),
    db.delete(writeUpDrafts).where(and(eq(writeUpDrafts.gameId, game.id), still)),
    db.delete(toolIdeas).where(and(eq(toolIdeas.gameId, game.id), still)),
    db
      .delete(fillInRuns)
      .where(and(eq(fillInRuns.gameId, game.id), still))
      .returning({ runId: fillInRuns.runId }),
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
  const known = [...(removed[0].artPath === null ? [] : [removed[0].artPath]), ...removedBooks.map(storedRulebookPath)];
  const runId = removedRuns[0]?.runId ?? null;
  if (deps.runs && runId !== null) await cancelRun(deps.runs, game, runId);
  if (deps.files) await deleteFiles(deps.files, game, known);
}

/**
 * Cancels a removed game's fill-in run. Never throws: a failure is reported,
 * naming the run, as the game is gone already.
 */
async function cancelRun(runs: Pick<GithubDeps, 'cancel'>, game: { id: string; name: string }, runId: number) {
  await runs.cancel(runId).catch((err: unknown) =>
    reportError(
      'removeGame: cancelling a removed game’s fill-in run failed',
      new Error(
        `${game.name} (${game.id}) was removed, but its fill-in run ${runUrl(runId)} may still be going: cancel it in GitHub`,
        {
          cause: err,
        },
      ),
    ),
  );
}

/**
 * Deletes a removed game's files: `known`, the paths its rows named, and
 * every other picture under its id. Never throws: what fails is reported,
 * naming the files left, as the game is gone already.
 */
async function deleteFiles(files: FileStoreDeps, game: { id: string; name: string }, known: string[]) {
  const prefix = artPrefix(game.id);
  const pictures = await files.list(prefix).catch(async (err: unknown) => {
    await reportError(
      'removeGame: listing a removed game’s pictures failed',
      new Error(
        `${game.name} (${game.id}) was removed, but its pictures under ${prefix} couldn't be listed: any there are left in the store`,
        { cause: err },
      ),
    );
    return [];
  });
  const paths = [...new Set([...known, ...pictures.filter((path) => parseArtPath(path)?.gameId === game.id)])];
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
