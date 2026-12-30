// The box art the owner picked, stored with the write that names it (#408).

import type { SuggestionsDeps } from './deps.js';
import type { PickedArt } from './gameDetails.js';
import { type BoxArtPick, parsePick } from '../_lib/boxArtPick.js';
import { ApiError } from './errors.js';
import { ArtFailure } from '../_lib/boxArt.js';
import { coversOf } from './lookups.js';
import { contentHash, artPath } from '../_lib/blobFiles.js';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { games } from '../_db/schema.js';
import { eq } from 'drizzle-orm';
import { reportError } from '../_lib/sentry.js';
import { present } from '../../shared/must.ts';

/** The pick the owner sent, cleaned: none for an absent or null one, a 400 for one out of range. */
export function pickOf(raw: unknown): BoxArtPick | null {
  if (raw === undefined || raw === null) return null;
  const pick = parsePick(raw);
  if (pick === null) throw new ApiError(400, 'art must be a cover id with zoom, x and y each from 0 to 1');
  return pick;
}

/** The deadline a pick's art step runs within, started at the operation's top; a 503 where no store is configured. */
export function artDeadline(deps: SuggestionsDeps, pick: BoxArtPick | null, name: string): AbortSignal | null {
  if (pick === null) return null;
  if (!deps.art || !deps.covers) {
    throw new ApiError(503, `${name} wasn't saved: this deployment has no file store for box art`);
  }
  return deps.art.deadline();
}

/**
 * Makes `pick`'s art, or refuses: 400 for a cover not the entry's, 502 for BGG, store or
 * deadline failures. Nothing is stored until ownership is known.
 */
export async function pickArt(
  deps: SuggestionsDeps,
  { gameId, bggId, name }: { gameId: string; bggId: number | undefined; name: string },
  pick: BoxArtPick,
  deadline: AbortSignal,
): Promise<PickedArt> {
  const art = present(deps.art);
  if (bggId === undefined) throw new ApiError(400, `${name} has no BoardGameGeek entry to pick a cover from`);
  const failed = (what: string) => (err: unknown) => {
    if (!(err instanceof ArtFailure)) throw err;
    throw new ApiError(
      502,
      `${name} wasn't saved: its box art couldn't be ${what} (${err.message}). Try again in a minute.`,
      {},
      err,
    );
  };
  const covers = await coversOf(deps, bggId, deadline);
  if (covers.outcome !== 'found' && covers.outcome !== 'none') {
    throw new ApiError(502, `${name} wasn't saved: BoardGameGeek's covers couldn't be checked. Try again in a minute.`);
  }
  const cover = covers.outcome === 'found' ? covers.covers.find((c) => c.imageId === pick.imageId) : undefined;
  if (!cover) throw new ApiError(400, `that cover is not one of ${name}'s English editions on BoardGameGeek`);
  const url = await art.locate({ image: cover.image }, deadline).catch(failed('found'));
  const bytes = await art.download(url, deadline).catch(failed('fetched'));
  const webp = await art.convert(bytes, { zoom: pick.zoom, x: pick.x, y: pick.y }).catch(failed('cut'));
  const hash = contentHash(webp);
  const path = artPath(gameId, hash);
  await art.put(path, webp, deadline).catch(failed('saved'));
  return { artPath: path, artHash: hash, deadline };
}

/**
 * Without a pick, a new game gets the entry's main picture. Failure or deadline refuses the add
 * (502). Null only with no store or entry.
 */
export async function mainArt(
  deps: SuggestionsDeps,
  { gameId, bggId, name }: { gameId: string; bggId: number | undefined; name: string },
  deadline: AbortSignal | undefined,
): Promise<PickedArt | null> {
  const art = deps.art;
  if (!art || bggId === undefined || !deadline) return null;
  const failed = (what: string) => (err: unknown) => {
    if (!(err instanceof ArtFailure)) throw err;
    throw new ApiError(
      502,
      `${name} wasn't saved: its box art couldn't be ${what} (${err.message}). Try again in a minute.`,
      {},
      err,
    );
  };
  const url = await art.locate({ item: bggId }, deadline).catch(failed('found'));
  const bytes = await art.download(url, deadline).catch(failed('fetched'));
  const webp = await art.convert(bytes).catch(failed('cut'));
  const hash = contentHash(webp);
  const path = artPath(gameId, hash);
  await art.put(path, webp, deadline).catch(failed('saved'));
  return { artPath: path, artHash: hash, deadline };
}

/**
 * Deletes a pick's file after a failed write, in production only, unless a game names the path
 * (a double tap). Failures are reported.
 */
export async function dropUnusedArt(deps: SuggestionsDeps, db: LibSQLDatabase, path: string): Promise<void> {
  if (!deps.files) return;
  try {
    const [named] = await db.select({ id: games.id }).from(games).where(eq(games.artPath, path));
    if (!named) await deps.files.del([path]);
  } catch (err) {
    await reportError(
      'suggestions: deleting a box art that was not saved failed',
      new Error(`the box art ${path} is left in the store`, { cause: err }),
    );
  }
}

/** Runs the write for a pick's art: refused past the deadline; the file dropped if it throws. */
export async function writing<T>(
  deps: SuggestionsDeps,
  db: LibSQLDatabase,
  picked: PickedArt | null,
  name: string,
  run: () => Promise<T>,
): Promise<T> {
  if (picked === null) return run();
  try {
    if (picked.deadline.aborted) {
      throw new ApiError(502, `${name} wasn't saved: its box art took too long. Try again in a minute.`);
    }
    return await run();
  } catch (err) {
    await dropUnusedArt(deps, db, picked.artPath);
    throw err;
  }
}
