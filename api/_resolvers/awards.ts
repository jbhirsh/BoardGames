// A game's awards in the edit sheet: what the owner keeps by hand
// (`owner_awards`, by the game's BGG id) and Generate, which looks for more.
//
//   - `checkedAwards` reads the list an edit sends (untrusted input): at most
//     MAX_OWN, each a plain name, a year of 1900 or later (not past next
//     year), one of AWARD_RESULTS; a repeat of (name, year) keeps its best
//     result (a win replaces a nomination of it); one BoardGameGeek already
//     lists for the game (same name, year and result) is refused, as it would
//     show twice.
//   - `awardStatements` replaces the rows of one BGG id with that list. They
//     are the id's, so two games sharing an id share them (editGame says so).
//     editGame runs them in its own transaction.
//   - `findAwards` is Mutation.findAwards, the owner's alone, sent as JSON:
//     it asks Claude (api/_lib/awardSearch.ts) and answers candidates, never
//     writing. A game with no BGG match is refused (NO_BGG, 409).
//
// Refusals, each with its own `extensions.code`: NO_BGG (409), NOT_LISTED
// (409: the game was taken off the list), SPEND_LIMIT (429: the Console's
// spend cap, the draft rule: no cap in the app), AWARDS_UNUSABLE (502: Claude
// gave no list), AWARDS_TIMEOUT (504), FORBIDDEN (403, context.ts's
// requireAdmin).

import { eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { bggInfo, games, ownerAwards } from '../_db/schema.js';
import { checked, ownerAwardRow } from '../_db/validation.js';
import { isSpentLimit, onceMore } from '../_lib/claude.js';
import {
  AWARD_RESULTS,
  AWARDS_SEARCH_MS,
  awardKey,
  keepAwards,
  type AwardCandidate,
  type AwardResult,
  type AwardsWanted,
  type KnownAward,
} from '../_lib/awardSearch.js';
import { SLUG_RE } from '../_lib/slug.js';
import { ApiError } from './errors.js';

/** At most this many awards of the owner's per game. */
export const MAX_OWN = 100;

/** One award of the owner's, as an edit sends it. */
export interface OwnAward {
  name: string;
  year: number;
  result: AwardResult;
}

/** What Generate reaches outside itself: the database and Claude's search. */
export interface AwardsDeps {
  db: () => Promise<LibSQLDatabase>;
  search: (wanted: AwardsWanted, timeoutMs: number) => Promise<unknown>;
  now?: () => number;
}

/** How far a result counts: a win or an induction over a final over a nomination. */
const WEIGHT: Record<AwardResult, number> = { Winner: 3, Inductee: 3, Finalist: 2, Nominee: 1 };

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The honours BoardGameGeek lists for `bggId` (or for the id it borrows from), not the owner's own. */
export async function bggHonours(db: LibSQLDatabase, bggId: number): Promise<KnownAward[]> {
  const [info] = await db.select().from(bggInfo).where(eq(bggInfo.bggId, bggId));
  if (!info) return [];
  if (info.honoursFrom === null) return info.honours;
  const [from] = await db.select().from(bggInfo).where(eq(bggInfo.bggId, info.honoursFrom));
  return from?.honours ?? [];
}

/** The list an edit sends, checked (see the header); `listed` is what BoardGameGeek shows for the game. */
export function checkedAwards(raw: unknown, listed: readonly KnownAward[], thisYear: number): OwnAward[] {
  if (!Array.isArray(raw)) throw new ApiError(400, 'awards must be a list');
  if (raw.length > MAX_OWN) throw new ApiError(400, `A game keeps at most ${MAX_OWN} awards of your own`);
  const byKey = new Map<string, OwnAward>();
  for (const item of raw as unknown[]) {
    const a = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const result = AWARD_RESULTS.find((r) => r === a.result);
    if (typeof a.name !== 'string' || typeof a.year !== 'number' || result === undefined)
      throw new ApiError(400, 'each award needs a name, a year and a result (Winner, Nominee, Finalist or Inductee)');
    const { year } = a;
    const name = tidy(a.name);
    if (name === '' || name.length > 200 || /[\p{C}]/u.test(name))
      throw new ApiError(400, 'an award has a name of 1 to 200 characters');
    if (!Number.isInteger(year) || year < 1900 || year > thisYear + 1)
      throw new ApiError(400, `${name}: the year is a whole number from 1900 to ${thisYear + 1}`);
    // One BoardGameGeek lists by now (it may have added it after the owner did) isn't kept: it would show twice.
    if (listed.some((l) => awardKey(l.name, l.year) === awardKey(name, year) && l.result === result)) continue;
    const key = awardKey(name, year);
    const kept = byKey.get(key);
    if (!kept || WEIGHT[result] > WEIGHT[kept.result]) byKey.set(key, { name, year, result });
  }
  return [...byKey.values()];
}

/** The statements that make `list` the owner's awards for `bggId`, for the caller's transaction. */
export function awardStatements(
  db: Pick<LibSQLDatabase, 'delete' | 'insert'>,
  bggId: number,
  list: readonly OwnAward[],
) {
  const rows = list.map((a) => checked(ownerAwardRow, { bggId, ...a }, `${a.name}'s award row`));
  return [
    db.delete(ownerAwards).where(eq(ownerAwards.bggId, bggId)),
    ...(rows.length > 0 ? [db.insert(ownerAwards).values(rows)] : []),
  ];
}

/** What Generate answers: candidates for the owner to tick. */
export interface FoundAwards {
  gameId: string;
  awards: AwardCandidate[];
}

// An aborted search: the SDK's own error for the signal, or the signal's.
const TIMEOUT_NAMES = ['TimeoutError', 'AbortError', 'APIUserAbortError'];

/** Asks Claude for honours the game doesn't show yet and answers them, writing nothing. */
export async function findAwards(deps: AwardsDeps, id: unknown): Promise<FoundAwards> {
  if (typeof id !== 'string' || !SLUG_RE.test(id)) throw new ApiError(400, 'invalid id');
  const db = await deps.db();
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) throw new ApiError(404, 'game not found');
  if (game.status === 'removed') throw new ApiError(409, `${game.name} was taken off the list`, { code: 'NOT_LISTED' });
  if (game.bggId === null)
    throw new ApiError(409, `${game.name} has no BoardGameGeek match yet: match it first`, { code: 'NO_BGG' });
  const own = await db.select().from(ownerAwards).where(eq(ownerAwards.bggId, game.bggId));
  const known: KnownAward[] = [...(await bggHonours(db, game.bggId)), ...own];
  const now = deps.now ?? Date.now;
  let reported: unknown;
  // One budget for the search, its retry included: a second try gets what is left, so both end inside the guard.
  const deadline = now() + AWARDS_SEARCH_MS;
  try {
    reported = await onceMore(() =>
      deps.search(
        { name: game.name, bggId: game.bggId as number, year: game.year, known },
        Math.max(0, deadline - now()),
      ),
    );
  } catch (err) {
    if (isSpentLimit(err))
      throw new ApiError(429, 'The Claude spend limit is reached: try again later', { code: 'SPEND_LIMIT' }, err);
    if (err instanceof Error && TIMEOUT_NAMES.includes(err.name))
      throw new ApiError(504, 'Looking for awards took too long: try again', { code: 'AWARDS_TIMEOUT' }, err);
    throw err;
  }
  if (reported === null)
    throw new ApiError(502, 'Claude gave no list of awards: try again', { code: 'AWARDS_UNUSABLE' });
  return { gameId: game.id, awards: keepAwards(reported, known, new Date(now()).getUTCFullYear()) };
}
