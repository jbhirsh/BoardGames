// The owner moving a game between the wishlist, Coming Soon and the
// collection (#375): Mutation.moveGame, setCollectionDetails.
//
//   wanted   -> arriving  "We bought it"
//   arriving -> owned     "It's arrived" (Change details, ticked)
//
// The collection is `games` rows with status `owned` or `arriving` (#290's
// part 4), so a move changes a row's status and fills what the games query
// needs of a collection game: it makes `players`, `dur`, `short`, `video`,
// `image` and `group` non-null, and one null in any of them fails the whole
// query for every visitor. So a move to Coming Soon
//   - fills `short` (BoardGameGeek's summary, which also sets `bgg_summary`,
//     else the description's first sentence, with the wishlist card's
//     fallbacks), `video` (kept, else the wishlist card's search), the
//     group the owner chose and the due label, if any, and puts the game
//     last in the owner's order, the position worked out inside the same
//     UPDATE so two moves can't take one place;
//   - refuses, with a plain 409, a game that has no players, no known
//     playing time or no box art: the owner edits it on the wishlist first.
//
// A game on Coming Soon or the shelf should have its box art in the Blob
// store (`art_path`, `art_hash`): the indexing run (scripts/index-files.ts)
// refuses a store where one hasn't. So a move of a game whose row names no
// art there, either way, first fetches BoardGameGeek's full-size picture
// (by the image id its `image` link names, else its entry's main image) and
// puts it in the store (api/_lib/boxArt.ts), and the move's UPDATE records
// its path and hash with the rest. A wishlist game with nothing on
// BoardGameGeek to fetch from is refused with a 409 (the owner gives it its
// entry on the wishlist first). A game already on Coming Soon can't be
// edited there, so It's arrived moves one with nothing to fetch from without
// art: it lacked it on Coming Soon too, and index-files' refusal names it and
// the commands that give it art. BoardGameGeek having no picture after all
// (a 404, none for the entry, not a picture) counts as nothing to fetch from,
// once the entry's main image has been tried in place of a picture that's
// gone. BoardGameGeek or the store failing for the moment, or the art step
// running past its deadline (boxArt.ts's ART_BUDGET_MS, checked before the
// UPDATE), is a 502 and a deployment with no store a 503, each naming the
// game and the step; any other failure of the store's (a refused token) is
// reported as a fault. A refused move leaves the row as it was; the picture,
// if it was saved, stays in the store under the game's id, and the next try
// writes the same path. A game removed between the move's read and its
// UPDATE has no row to name the picture, so the move deletes it again
// (production only, as Remove does, removal.ts), reporting it if it can't.
//
// Each move is one conditional UPDATE from the status it expects, with
// RETURNING: a double tap moves the game once, and the second answers 409
// with where the game is now. Votes stay (the row keeps its id and its
// vote rows, which castVote ignores for a game not on the wishlist).
//
// There is no move back to the wishlist. Any game on Coming Soon or in the
// collection, imported or moved on the site, can have its group and due
// label changed (setCollectionDetails); its write-up, rulebooks and games
// inside it stay as they are, which only a script changes. A game owned
// from the site has no rulebook, write-up or score pad, its box art is
// BoardGameGeek's picture cut square, and a due label is optional.

import { and, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { COLLECTION_GROUPS } from '../_db/collectionRules.js';
import { bggInfo, games } from '../_db/schema.js';
import { checked as row, gameRow } from '../_db/validation.js';
import { artPath, contentHash, type FileStoreDeps } from '../_lib/blobFiles.js';
import { ArtFailure, artSources, type ArtDeps, type ArtSource } from '../_lib/boxArt.js';
import { reportError } from '../_lib/sentry.js';
import { shortDesc } from '../_lib/shortDesc.js';
import { ARRIVING_MAX } from '../_lib/limits.js';
import { ApiError } from './errors.js';
import { loadGame, PLACES, type SuggestionsDeps } from './suggestions.js';

type GameRowType = typeof games.$inferSelect;
type MoveTarget = 'arriving' | 'owned';

/** The game a move answers: where it is now. */
export interface Moved {
  id: string;
  name: string;
  status: MoveTarget;
}

export interface MoveInput {
  id: unknown;
  to: unknown;
  group?: unknown;
  arriving?: unknown;
}

export interface DetailsInput {
  id: unknown;
  group: unknown;
  arriving?: unknown;
}

/** The status a move to each place starts from. */
const FROM: Record<MoveTarget, GameRowType['status']> = { arriving: 'wanted', owned: 'arriving' };
const ANY_STATUS = ['wanted', 'arriving', 'owned', 'removed'] as const;

const isTarget = (v: unknown): v is MoveTarget => typeof v === 'string' && Object.hasOwn(FROM, v);

export function parseGroup(v: unknown): (typeof COLLECTION_GROUPS)[number] {
  const group = COLLECTION_GROUPS.find((g) => g === v);
  if (!group) throw new ApiError(400, `choose a group: ${COLLECTION_GROUPS.join(', ')}`);
  return group;
}

/** The due label, trimmed; blank or none is none. */
export function parseLabel(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new ApiError(400, 'the due label is text');
  const label = v.trim().replace(/\s+/g, ' ');
  if (label.length > ARRIVING_MAX) throw new ApiError(400, `the due label can be at most ${ARRIVING_MAX} characters`);
  return label === '' ? null : label;
}

/** What a game on the wishlist lacks that the collection needs, in words. */
function missingDetails(g: GameRowType): string[] {
  const missing: string[] = [];
  if (g.players == null) missing.push('its players');
  if (g.dur == null || g.minutes <= 0) missing.push('its playing time');
  if (g.image == null) missing.push('its box art');
  return missing;
}

const missingMessage = (g: GameRowType, missing: string[]) =>
  `${g.name} needs ${missing.join(' and ')} before it can move: edit it on the wishlist first`;

const moved = (g: Pick<GameRowType, 'id' | 'name' | 'status'>): Moved => ({
  id: g.id,
  name: g.name,
  status: g.status as MoveTarget,
});

/** Why a move that matched no row did: the game's place now, or what it still lacks. */
async function refusedMove(db: LibSQLDatabase, id: string, to: MoveTarget): Promise<ApiError> {
  const [now] = await db.select().from(games).where(eq(games.id, id));
  if (!now) return new ApiError(404, 'game not found');
  if (now.status !== FROM[to]) return new ApiError(409, `${now.name} is ${PLACES[now.status]} now`);
  const missing = to === 'arriving' ? missingDetails(now) : [];
  return missing.length > 0
    ? new ApiError(409, missingMessage(now, missing))
    : new ApiError(409, `${now.name} changed just now: look again`);
}

/** The fields a wishlist game takes on Coming Soon, apart from its place in the order. */
async function arrivingFields(db: LibSQLDatabase, game: GameRowType, group: string, label: string | null) {
  const [info] =
    game.bggId == null
      ? []
      : await db.select({ summary: bggInfo.summary }).from(bggInfo).where(eq(bggInfo.bggId, game.bggId));
  const summary = info?.summary?.trim() ?? '';
  const description =
    game.description.trim() || (game.source === 'owner' ? 'Added by the owner.' : 'No description yet.');
  return {
    status: 'arriving' as const,
    short: summary || shortDesc(description),
    bggSummary: summary !== '',
    video: game.video ?? `how to play ${game.name} board game`,
    collectionGroup: group,
    arriving: label,
  };
}

/** The picture's bytes, or the lasting failure of the last place it was looked for. */
async function fetchArt(art: ArtDeps, sources: ArtSource[], deadline: AbortSignal): Promise<Uint8Array | ArtFailure> {
  let gone: ArtFailure | undefined;
  for (const source of sources) {
    try {
      return await art.convert(await art.download(await art.locate(source, deadline), deadline));
    } catch (err) {
      // A picture that's gone: the entry's main image may still be there.
      if (!(err instanceof ArtFailure && err.lasting)) throw err;
      gone = err;
    }
  }
  return gone!;
}

/**
 * The art columns a move writes: none for a game whose row already names
 * its art in the store; otherwise BoardGameGeek's full-size picture, found,
 * fetched, cut and put in the store, its path and hash, all within one
 * deadline. Refuses (see the header) when it can't be, but for a game
 * BoardGameGeek has no picture for on It's arrived (`orNone`): that one
 * moves without art, as it lacked it on Coming Soon too.
 */
async function artFields(
  art: ArtDeps | null | undefined,
  game: GameRowType,
  orNone = false,
): Promise<Pick<GameRowType, 'artPath' | 'artHash'> | Record<string, never>> {
  if (game.artPath !== null && game.artHash !== null) return {};
  const none = (why: string) => {
    if (orNone) return {};
    throw new ApiError(
      409,
      `${game.name} has no box art in the store and none on BoardGameGeek to take (${why}): give it its BoardGameGeek entry on the wishlist first`,
    );
  };
  const sources = artSources(game);
  if (sources.length === 0) return none('no BoardGameGeek link or entry');
  if (!art) throw new ApiError(503, `${game.name} didn't move: this deployment has no file store for its box art`);
  // A failure of the moment is a 502 to try again; a fault of ours (or a
  // refused store token) passes on, for guarded() to report.
  const failed = (what: string) => (err: unknown) => {
    if (!(err instanceof ArtFailure)) throw err;
    const message = `${game.name} didn't move: its box art couldn't be ${what} (${err.message}). Try again in a minute.`;
    throw new ApiError(502, message, {}, err);
  };
  const deadline = art.deadline();
  // Past the deadline, nothing more is written: guarded() may have answered already.
  const late = (what: string) => {
    if (deadline.aborted) failed(what)(new ArtFailure('it took too long'));
  };
  const fetched = await fetchArt(art, sources, deadline).catch(failed('fetched'));
  if (fetched instanceof ArtFailure) return none(fetched.message);
  late('fetched');
  const hash = contentHash(fetched);
  const path = artPath(game.id, hash);
  await art.put(path, fetched, deadline).catch(failed('saved'));
  late('saved');
  return { artPath: path, artHash: hash };
}

/**
 * Moves a game one step (see the header). `group` is required, and `arriving`
 * optional, for a move to Coming Soon; a move into the collection takes
 * `group` optionally (Change details' It's arrived sends it, saved with the
 * move) and ignores `arriving`, as a game on the shelf has none.
 */
export async function moveGame(deps: Pick<SuggestionsDeps, 'db' | 'art' | 'files'>, input: MoveInput): Promise<Moved> {
  const db = await deps.db();
  if (!isTarget(input.to)) throw new ApiError(400, 'a game moves to Coming Soon or the collection');
  const to = input.to;
  const game = await loadGame(db, input.id, ANY_STATUS);
  if (game.status !== FROM[to]) throw new ApiError(409, `${game.name} is ${PLACES[game.status]} now`);

  let updated: Pick<GameRowType, 'id' | 'name' | 'status'>[];
  // The art this move put in the store, if it put any.
  let art: Awaited<ReturnType<typeof artFields>>;
  if (to === 'arriving') {
    const group = parseGroup(input.group);
    const label = parseLabel(input.arriving);
    const missing = missingDetails(game);
    if (missing.length > 0) throw new ApiError(409, missingMessage(game, missing));
    const arriving = await arrivingFields(db, game, group, label);
    // Checked before the art is fetched, so a row that fails it leaves no unused file; the art
    // columns are artPath() and contentHash()'s own.
    row(gameRow, { ...game, ...arriving, position: 0 }, `${game.name}'s row`);
    art = await artFields(deps.art, game);
    const fields = { ...arriving, ...art };
    updated = await db
      .update(games)
      .set({
        ...fields,
        position: sql`(SELECT COALESCE(MAX(${games.position}), -1) + 1 FROM ${games} WHERE ${games.status} IN ('owned', 'arriving'))`,
      })
      .where(
        and(
          eq(games.id, game.id),
          eq(games.status, 'wanted'),
          isNotNull(games.players),
          isNotNull(games.dur),
          gt(games.minutes, 0),
          isNotNull(games.image),
        ),
      )
      .returning({ id: games.id, name: games.name, status: games.status });
  } else {
    // It's arrived saves the group the owner chose with the move, and any art it fetched, in the
    // same UPDATE: a refused move changes nothing, its due label and group included.
    const group = input.group === undefined || input.group === null ? undefined : parseGroup(input.group);
    art = await artFields(deps.art, game, true);
    updated = await db
      .update(games)
      .set({ status: 'owned', arriving: null, ...(group ? { collectionGroup: group } : {}), ...art })
      .where(and(eq(games.id, game.id), eq(games.status, 'arriving')))
      .returning({ id: games.id, name: games.name, status: games.status });
  }
  if (updated.length === 0) {
    const refused = await refusedMove(db, game.id, to);
    if (refused.status === 404 && art.artPath) await dropArt(deps.files, game, art.artPath);
    throw refused;
  }
  return moved(updated[0]);
}

/**
 * Deletes the box art a move put in the store for a game removed before the
 * move's UPDATE: no row names it now, so the indexing run would refuse it.
 * Only where a removal deletes files too (production, `files`); a failed
 * delete is reported with the path, as the move's own refusal stands.
 */
async function dropArt(files: FileStoreDeps | null | undefined, game: GameRowType, path: string): Promise<void> {
  if (!files) return;
  await files.del([path]).catch((err: unknown) =>
    reportError(
      'moveGame: deleting the box art of a game removed during its move failed',
      new Error(
        `${game.name} (${game.id}) was removed during its move, but the box art the move saved is left in the store: ${path}`,
        {
          cause: err,
        },
      ),
    ),
  );
}

/**
 * Changes the group and due label of any game on Coming Soon or in the
 * collection, imported or moved on the site. A game in the collection has
 * no due label.
 */
export async function setCollectionDetails(deps: Pick<SuggestionsDeps, 'db'>, input: DetailsInput): Promise<Moved> {
  const db = await deps.db();
  const game = await loadGame(db, input.id, ['arriving', 'owned']);
  const group = parseGroup(input.group);
  const label = parseLabel(input.arriving);
  if (game.status === 'owned' && label !== null)
    throw new ApiError(400, `${game.name} is here, so it has no due label`);
  // parseGroup and parseLabel have checked all it writes. The row isn't
  // checked whole: an imported game's holds what the wishlist's rules don't
  // allow (its box art is the collection's own file).
  const fields = { collectionGroup: group, arriving: label };
  const updated = await db
    .update(games)
    .set(fields)
    .where(and(eq(games.id, game.id), eq(games.status, game.status)))
    .returning({ id: games.id, name: games.name, status: games.status });
  if (updated.length === 0) {
    const [now] = await db.select().from(games).where(eq(games.id, game.id));
    throw new ApiError(409, `${now?.name ?? game.name} is ${PLACES[now?.status ?? 'removed']} now`);
  }
  return moved(updated[0]);
}
