// Asking BoardGameGeek: a game by name or id, a new game's details and the box art picker's covers
// (#408). Failures are reported and answered, never thrown.

import type { SuggestionsDeps } from './deps.js';
import type { LookupResult, BggItem } from '../_lib/bgg.js';
import { reportError } from '../_lib/sentry.js';
import * as Sentry from '@sentry/node';
import { type Details, fromLookup, validateGame, type Looked } from './gameDetails.js';
import { ApiError } from './errors.js';
import type { CoversResult, Cover } from '../_lib/editions.js';
import { parseBggRef } from '../_lib/bggId.js';

/**
 * Runs the BGG lookup, never throwing. A bad token would read as "no match", so it's a Sentry
 * error naming BGG_API_TOKEN; exceptions too; misses aren't.
 */
export async function lookUp(deps: SuggestionsDeps, game: string, similar = false): Promise<LookupResult | null> {
  const { lookup } = deps;
  if (!lookup) return null;
  return reported(await attempt(() => (similar ? lookup(game, true) : lookup(game))));
}

/** `lookUp`'s by-id twin, for an edit or a pasted id; the same reports. */
export async function lookUpId(deps: SuggestionsDeps, bggId: number, rpg: boolean): Promise<LookupResult | null> {
  const { lookupById } = deps;
  if (!lookupById) return null;
  return reported(await attempt(() => (rpg ? lookupById(bggId, true) : lookupById(bggId))));
}

/** A lookup's result, a throw turned into `unavailable` with its cause. */
async function attempt(run: () => Promise<LookupResult>): Promise<LookupResult> {
  try {
    return await run();
  } catch (err) {
    return { outcome: 'unavailable', cause: err };
  }
}

/** Reports a lookup that failed for a reason the owner can fix, and passes it on. */
async function reported(result: LookupResult): Promise<LookupResult> {
  if (result.outcome === 'no-token') {
    await reportError(
      'suggestions: BoardGameGeek lookup skipped',
      new Error('BGG_API_TOKEN is not set, so BoardGameGeek lookups are skipped and new wishlist games get no details'),
    );
  } else if (result.outcome === 'refused') {
    await reportError(
      'suggestions: BoardGameGeek lookup refused',
      new Error(`BoardGameGeek refused BGG_API_TOKEN (HTTP ${result.status}), so new wishlist games get no details`),
    );
  } else if (result.outcome === 'unavailable' && result.cause !== undefined) {
    Sentry.captureException(result.cause);
    console.error('suggestions: BoardGameGeek lookup failed', result.cause);
  }
  return result;
}

/** BGG's summary and honours for previewed details, best effort: an outage leaves them for the refresh. */
async function itemFor(deps: SuggestionsDeps, bggId: number | undefined): Promise<BggItem | null> {
  if (bggId === undefined || !deps.item) return null;
  return deps.item(bggId);
}

/** A new game's saved details: `given` previewed ones (summary and honors by id), else a fresh lookup of `game`. */
export async function detailsFor(
  deps: SuggestionsDeps,
  game: string,
  given: Details | null | undefined,
): Promise<Looked> {
  if (given !== undefined) {
    const item = await itemFor(deps, given?.bggId);
    return { details: given, weight: given?.weight, bggName: item?.name, item };
  }
  const result = await lookUp(deps, game);
  // Never guess between games sharing a name (#367): it waits until the owner picks.
  if (result?.outcome === 'ambiguous') {
    throw new ApiError(409, `BoardGameGeek has several games called ${game}: look it up and choose the one you mean`, {
      code: 'AMBIGUOUS',
    });
  }
  if (result?.outcome !== 'found') return { details: null, lookup: result?.outcome };
  const d = result.details;
  const item = d.honours ? { ...(d.summary ? { summary: d.summary } : {}), honours: d.honours } : null;
  return { details: fromLookup(d), weight: d.weight, bggName: d.name, item, lookup: 'found' };
}

/** How long BoardGameGeek has to list a game's covers for the picker, at most. */
const COVERS_MS = 6000;

/** What boxArtCovers answers: why there are no covers, or the covers. */
export interface CoversAnswer {
  outcome: CoversResult['outcome'];
  covers: Cover[];
}

/** The pickable covers; never throws for BGG's side: token problems go to Sentry, failures answer `unavailable`. */
export async function boxArtCovers(deps: SuggestionsDeps, bggId: number): Promise<CoversAnswer> {
  if (!Number.isSafeInteger(bggId) || bggId <= 0) throw new ApiError(400, 'bggId must be a positive whole number');
  const result = await coversOf(deps, bggId, AbortSignal.timeout(COVERS_MS));
  return { outcome: result.outcome, covers: result.outcome === 'found' ? result.covers : [] };
}

/** deps.covers' answer, a throw turned into `unavailable`, the owner-fixable ones reported. */
export async function coversOf(deps: SuggestionsDeps, bggId: number, signal: AbortSignal): Promise<CoversResult> {
  if (!deps.covers) return { outcome: 'unavailable' };
  let result: CoversResult;
  try {
    result = await deps.covers(bggId, signal);
  } catch (cause) {
    result = { outcome: 'unavailable', cause };
  }
  if (result.outcome === 'no-token') {
    await reportError(
      'suggestions: BoardGameGeek covers skipped',
      new Error('BGG_API_TOKEN is not set, so the box art picker has no covers'),
    );
  } else if (result.outcome === 'refused') {
    await reportError(
      'suggestions: BoardGameGeek covers refused',
      new Error(`BoardGameGeek refused BGG_API_TOKEN (HTTP ${result.status}), so the box art picker has no covers`),
    );
  } else if (result.outcome === 'unavailable' && result.cause !== undefined) {
    Sentry.captureException(result.cause);
    console.error('suggestions: BoardGameGeek covers failed', result.cause);
  }
  return result;
}

/** Looks a game up without storing anything, for the add form and the queue to show. */
export async function previewGame(deps: SuggestionsDeps, game: unknown): Promise<LookupResult> {
  const g = validateGame(game);
  if (!g.ok) throw new ApiError(400, g.error);
  // The owner picks from what a preview offers, so it may offer games with a similar name.
  const result = await lookUp(deps, g.game, true);
  return result ?? { outcome: 'unavailable' };
}

/** Looks up a pasted BGG id or link without storing, for the edit form; else 400. */
export async function previewBggId(deps: SuggestionsDeps, raw: unknown): Promise<LookupResult> {
  const ref = parseBggRef(raw);
  if (ref === null) throw new ApiError(400, BGG_ID_ERROR);
  if (ref.family) {
    const { lookupFamily } = deps;
    if (!lookupFamily) return { outcome: 'unavailable' };
    return reported(await attempt(() => lookupFamily(ref.id)));
  }
  return (await lookUpId(deps, ref.id, ref.rpg)) ?? { outcome: 'unavailable' };
}

export const BGG_ID_ERROR = 'paste a BoardGameGeek game link (boardgamegeek.com/boardgame/… or /rpg/…) or its id';
