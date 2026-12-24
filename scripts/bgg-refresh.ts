// Refreshes `bgg_info` during production builds, after migrations; never
// fails the build.
//
//   npm run bgg-refresh          the development database (DEV_DB_PATH)
//
// Imports only what Node loads as-is (schema, connection, BGG's module).

import { pathToFileURL } from 'node:url';
import { asc, eq, ne } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { open, recordedEnvironment, type Env } from '../api/_db/connection.ts';
import { checkEnvironment } from '../api/_db/environment.ts';
import { bggInfo, games, ownerAwards, subGames } from '../api/_db/schema.ts';
import { fetchBggItem, fetchBggWeight, type FetchLike } from '../api/_lib/bggSite.ts';
import { deployTarget } from './db-migrate.ts';

/** How many ids one build asks BGG about at most. */
export const PER_BUILD = 10;
/** How old a row may get before a build refreshes it. */
export const REFRESH_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * This build's ids: rowless first, then the oldest stale, PER_BUILD
 * total. A failed row retries tomorrow.
 */
export function due(
  known: readonly number[],
  rows: ReadonlyArray<{ bggId: number; fetchedAt: number }>,
  now: number,
): number[] {
  const have = new Set(rows.map((r) => r.bggId));
  const missing = known.filter((id) => !have.has(id));
  const stale = [...rows]
    .filter((r) => now - r.fetchedAt > REFRESH_AFTER_MS)
    .sort((a, b) => a.fetchedAt - b.fetchedAt)
    .map((r) => r.bggId);
  return [...missing, ...stale].slice(0, PER_BUILD);
}

/** The monitor's slug in Sentry: its check-ins name it. */
export const MONITOR_SLUG = 'bgg-refresh';
/** The most a check-in may hold the build up. */
const CHECK_IN_TIMEOUT_MS = 5000;

/** The HTTP address of a cron check-in, from a DSN: none for one that isn't a Sentry DSN. */
export function checkInUrl(dsn: string | undefined, status: 'ok' | 'error'): string | undefined {
  try {
    const { protocol, host, username, pathname } = new URL(dsn ?? '');
    const project = /^\/(\d+)$/.exec(pathname)?.[1];
    if (!username || !project) return undefined;
    return `${protocol}//${host}/api/${project}/cron/${MONITOR_SLUG}/${username}/?status=${status}`;
  } catch {
    return undefined;
  }
}

/** Tells Sentry how a production build's refresh went; never throws, never waits long. */
async function checkIn(env: Env, status: 'ok' | 'error', request: FetchLike): Promise<void> {
  if (env.VERCEL_ENV !== 'production') return;
  const url = checkInUrl(env.SENTRY_DSN ?? env.VITE_SENTRY_DSN, status);
  if (!url) return;
  try {
    await request(url, { signal: AbortSignal.timeout(CHECK_IN_TIMEOUT_MS) });
  } catch {
    // Sentry unreachable: the build goes on, and the monitor shows the miss.
  }
}

export interface RefreshDeps {
  fetch?: FetchLike;
  now?: () => number;
  log?: (line: string) => void;
}

/** A failed row's wait before retry: a day, so it can't block others. */
const RETRY_MISS_MS = 24 * 60 * 60 * 1000;

async function refreshOne(db: LibSQLDatabase, bggId: number, request: FetchLike, at: number): Promise<boolean> {
  const item = await fetchBggItem(bggId, request);
  const [listed] = await db.select({ name: games.name }).from(games).where(eq(games.bggId, bggId));
  const name = listed?.name ?? `BoardGameGeek ${bggId}`;
  if (!item) {
    // Requeued to retry in a day: ids BGG never answers (merged, deleted)
    // would hog every build. Rowless ids get an empty row, dated alike,
    // joining the stale rotation.
    const retryAt = at - REFRESH_AFTER_MS + RETRY_MISS_MS;
    await db
      .insert(bggInfo)
      .values({ bggId, name, honours: [], fetchedAt: retryAt })
      .onConflictDoUpdate({ target: bggInfo.bggId, set: { fetchedAt: retryAt } });
    return false;
  }
  const weight = await fetchBggWeight(bggId, request);
  const row = {
    bggId,
    name: item.name ?? name,
    summary: item.summary ?? null,
    honours: item.honours,
    fetchedAt: at,
    ...(weight === undefined ? {} : { weight }),
  };
  await db.insert(bggInfo).values(row).onConflictDoUpdate({ target: bggInfo.bggId, set: row });
  return true;
}

/** Runs the refresh where it should, answering its log line; never throws. */
export async function refresh(env: Env, arg: string | undefined, deps: RefreshDeps = {}): Promise<string> {
  if (env.VERCEL && env.VERCEL_ENV !== 'production') return 'bgg-refresh: production builds only; skipped.';
  const log = deps.log ?? console.log;
  const request = deps.fetch ?? fetch;
  const now = (deps.now ?? Date.now)();
  try {
    const { expected, conn } = deployTarget(env, arg, 'refreshes');
    const { db, client } = open(conn);
    try {
      checkEnvironment(await recordedEnvironment(db), expected);
      const listed = await db.select({ bggId: games.bggId }).from(games).where(ne(games.status, 'removed'));
      const inside = await db.select({ bggId: subGames.bggId }).from(subGames);
      const rows = await db
        .select({ bggId: bggInfo.bggId, fetchedAt: bggInfo.fetchedAt, honoursFrom: bggInfo.honoursFrom })
        .from(bggInfo)
        .orderBy(asc(bggInfo.fetchedAt));
      // Editions lending honors, and games with owner awards, need rows
      // too, or theirs don't show.
      const awarded = await db.select({ bggId: ownerAwards.bggId }).from(ownerAwards);
      const known = [
        ...new Set([
          ...[...listed, ...inside].flatMap((g) => (g.bggId ? [g.bggId] : [])),
          ...rows.flatMap((r) => (r.honoursFrom ? [r.honoursFrom] : [])),
          ...awarded.map((a) => a.bggId),
        ]),
      ];
      // Fills missing rows (new, contained and unanswered wishlist games), then refreshes stale ones,
      // serially (jbhirsh/ci#58). Misses (429 included) retry next build. Only main's production runs it. No
      // weekly workflow (#290: no token).
      const ids = due(known, rows, now);
      let refreshed = 0;
      for (const id of ids) {
        if (await refreshOne(db, id, request, now)) refreshed++;
        else log(`bgg-refresh: BoardGameGeek didn't answer for ${id}; the next build tries again.`);
      }
      // A Sentry cron check-in (#359): `ok` if refreshed or nothing due, else `error`; repeated failures
      // alert. No SDK in build scripts: one request from the DSN
      // (docs.sentry.io/product/crons/getting-started/http), never blocking.
      await checkIn(env, ids.length > 0 && refreshed === 0 ? 'error' : 'ok', request);
      return `bgg-refresh: refreshed ${refreshed} of ${ids.length}.`;
    } finally {
      client.close();
    }
  } catch (err) {
    await checkIn(env, 'error', request);
    return `bgg-refresh: skipped (${err instanceof Error ? err.message : String(err)}); the build goes on.`;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await refresh(process.env, process.argv[2]));
}
