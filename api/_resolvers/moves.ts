// The owner's moveGame (#375, #456): wishlist to Coming Soon or shelf, Coming Soon to shelf,
// never back. Collection rows need `players`, `dur`, `short`, `video`, `image`, `group`; one
// null fails the games query for everyone. Each move is one conditional UPDATE, so double taps
// move once (else 409). Votes stay.

import type { SuggestionsDeps } from './deps.js';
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
import { parseArrives } from '../_lib/arrives.js';
import { inferGroup } from '../_lib/section.js';
import { ApiError } from './errors.js';
import { loadGame, PLACES } from './gameDetails.js';
import { must } from '../../shared/must.ts';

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

/** The statuses each move starts from (#456). */
const FROM: Record<MoveTarget, readonly GameRowType['status'][]> = {
  arriving: ['wanted'],
  owned: ['wanted', 'arriving'],
};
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
  if (!FROM[to].includes(now.status)) return new ApiError(409, `${now.name} is ${PLACES[now.status]} now`);
  const missing = now.status === 'wanted' ? missingDetails(now) : [];
  return missing.length > 0
    ? new ApiError(409, missingMessage(now, missing))
    : new ApiError(409, `${now.name} changed just now: look again`);
}

/** The fields a wishlist game takes on Coming Soon, apart from its place in the order. */
async function arrivingFields(
  db: LibSQLDatabase,
  game: GameRowType,
  group: string,
  label: string | null,
  status: MoveTarget,
) {
  const [info] =
    game.bggId == null
      ? []
      : await db.select({ summary: bggInfo.summary }).from(bggInfo).where(eq(bggInfo.bggId, game.bggId));
  const summary = info?.summary?.trim() ?? '';
  const description =
    game.description.trim() || (game.source === 'owner' ? 'Added by the owner.' : 'No description yet.');
  // A line the owner wrote on the sheet stays as written, and BoardGameGeek's no longer stands in for it.
  const written = game.short?.trim() ?? '';
  return {
    status,
    short: written || summary || shortDesc(description),
    bggSummary: written === '' && summary !== '',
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
  return must(gone);
}

/**
 * The art columns a move writes, none if the row has stored art (index-files.ts refuses a shelf
 * game without). Else BGG's picture within one deadline. With `orNone` (It's arrived), one BGG
 * lacks moves without art.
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
  // Momentary failures are a 502 to retry; our faults or a refused token go to guarded().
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

type Db = Awaited<ReturnType<SuggestionsDeps['db']>>;
type MoveDeps = Pick<SuggestionsDeps, 'db' | 'art' | 'files'>;
type To = Parameters<typeof refusedMove>[2];

/** The row as moved (none when the UPDATE refused it), and the art this move put in the store. */
interface Move {
  updated: Pick<GameRowType, 'id' | 'name' | 'status'>[];
  art: Awaited<ReturnType<typeof artFields>>;
}

const sent = (group: unknown) => group !== undefined && group !== null;
const answered = { id: games.id, name: games.name, status: games.status };

/** Off the wishlist, to Coming Soon or the shelf. A refused move may leave saved art; a retry writes the same path. */
async function fromWishlist(deps: MoveDeps, db: Db, game: GameRowType, input: MoveInput, to: To): Promise<Move> {
  // The group is inferred from the keywords unless one is sent; the due date is Coming Soon's only.
  const group = sent(input.group) ? parseGroup(input.group) : inferGroup({ kw: game.keywords });
  const label = to === 'arriving' ? parseArrives(input.arriving) : null;
  const missing = missingDetails(game);
  if (missing.length > 0) throw new ApiError(409, missingMessage(game, missing));
  const arriving = await arrivingFields(db, game, group, label, to);
  // Checked before fetching art, so a failing row leaves no unused file.
  row(gameRow, { ...game, ...arriving, position: 0 }, `${game.name}'s row`);
  const art = await artFields(deps.art, game);
  const updated = await db
    .update(games)
    .set({
      ...arriving,
      ...art,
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
    .returning(answered);
  return { updated, art };
}

/** It's arrived saves the group and art in one UPDATE: a refused move changes nothing. */
async function arrived(deps: MoveDeps, db: Db, game: GameRowType, input: MoveInput): Promise<Move> {
  const group = sent(input.group) ? parseGroup(input.group) : undefined;
  const art = await artFields(deps.art, game, true);
  const updated = await db
    .update(games)
    .set({ status: 'owned', arriving: null, ...(group ? { collectionGroup: group } : {}), ...art })
    .where(and(eq(games.id, game.id), eq(games.status, 'arriving')))
    .returning(answered);
  return { updated, art };
}

/**
 * Moves a game one step, 409 without players, time or art. A wishlist game's `group` is inferred
 * unless sent; `arriving` is for Coming Soon only.
 */
export async function moveGame(deps: MoveDeps, input: MoveInput): Promise<Moved> {
  const db = await deps.db();
  if (!isTarget(input.to)) throw new ApiError(400, 'a game moves to Coming Soon or the collection');
  const to = input.to;
  const game = await loadGame(db, input.id, ANY_STATUS);
  if (!FROM[to].includes(game.status)) throw new ApiError(409, `${game.name} is ${PLACES[game.status]} now`);

  const { updated, art } =
    game.status === 'wanted' ? await fromWishlist(deps, db, game, input, to) : await arrived(deps, db, game, input);
  if (updated.length === 0) {
    const refused = await refusedMove(db, game.id, to);
    if (refused.status === 404 && art.artPath) await dropArt(deps.files, game, art.artPath);
    throw refused;
  }
  return moved(must(updated[0]));
}

/**
 * Deletes art stored for a game removed before the UPDATE (the index run would refuse it), in
 * production only. A failed delete is reported.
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
