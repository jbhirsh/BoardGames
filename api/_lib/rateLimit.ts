// Per-IP rate limits and the chat's daily budget, counted in `rate_limits` by key and fixed
// window. Twice the limit can pass at a boundary, accepted.
//
// Fail-open by default, so limits never take the API down. `failClosed` is the assistant's
// budget, as an outage would mean unbounded spend (#189).

import * as Sentry from '@sentry/node';
import { and, eq, lt, or, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { database } from '../_db/client.js';
import { connection } from '../_db/connection.js';
import { rateLimits } from '../_db/schema.js';
import { spendWindows, type SpendBudget } from './spend.js';
import { must } from '../../shared/must.ts';

/** What rateLimitRefusal needs: counts one request under a key, answering whether it may go ahead. */
export interface RateLimiter {
  limit: (key: string, defer?: (work: Promise<void>) => void) => Promise<{ success: boolean }>;
}

interface RateLimitOptions {
  /** The 429's message and code, for an operation that words its own refusal. */
  refusal?: { error: string; code?: string };
  /** Refuse with a 503 when the limiter can't answer, instead of allowing. */
  failClosed?: boolean;
  /** Keeps the limiter's sweep running after the answer (the request's waitUntil). */
  defer?: (work: Promise<void>) => void;
}

/** What a caller must say too: the limiter's name, in the log line each of its 429s writes (#356). */
export interface NamedRateLimitOptions extends RateLimitOptions {
  name: string;
}

interface MinimalReq {
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

function headerValue(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[v.length - 1] : v;
}

/**
 * Client IP for buckets, which callers mustn't control: x-real-ip, else x-forwarded-for's LAST
 * hop (Vercel's edge). Without one, a shared 'unknown' bucket.
 */
export function clientIp(req: MinimalReq): string {
  const realIp = headerValue(req.headers['x-real-ip'])?.trim();
  if (realIp) return realIp;
  const fwd = headerValue(req.headers['x-forwarded-for']);
  const last = fwd?.split(',').pop()?.trim();
  return last || req.socket?.remoteAddress || 'unknown';
}

/** Why a request was turned away: the status and body to answer with. */
export interface Refusal {
  status: 429 | 503;
  error: string;
  code?: string;
}

/** Logs a 429 (#356) with only the limiter's name, for Sentry counts. */
export function countRefusal(limiter: string): void {
  Sentry.logger.info('rate limit refused', { limiter });
}

/**
 * Counts a request under `key`. Returns null to proceed, or a 429, or 503 failing closed. No
 * limiter or a throw allows, unless `failClosed`.
 */
export async function rateLimitRefusal(
  limiter: RateLimiter | null,
  key: string,
  options: NamedRateLimitOptions,
): Promise<Refusal | null> {
  if (!limiter) return null;
  try {
    const { success } = await limiter.limit(key, options.defer);
    if (!success) {
      countRefusal(options.name);
      return { status: 429, ...(options.refusal ?? { error: 'Too many requests. Please slow down.' }) };
    }
    return null;
  } catch (err) {
    // Database out of reach or slow: report it, or limits silently stop. Don't await a flush, which
    // would slow every request for the outage. The reused container still delivers it.
    Sentry.captureException(err);
    if (options.failClosed) return { status: 503, error: 'Temporarily unavailable. Please try again later.' };
    return null;
  }
}

/** How often a count also sweeps expired rows: about one request in 50. */
const SWEEP_CHANCE = 1 / 50;

export interface CounterOptions {
  /** Refuse to wait longer than this for the count: it then throws, as a database error would. */
  timeoutMs?: number;
  now?: () => number;
  /** Whether this count also sweeps; random by default. */
  sweep?: () => boolean;
}

/** `work`, or a rejection once `ms` have passed. The work itself isn't cancelled: libSQL can't be. */
function within<T>(work: Promise<T>, ms: number | undefined): Promise<T> {
  if (ms === undefined) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`rate limiter timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * A fixed-window counter over `rate_limits`: `requests` per `windowSeconds`
 * for each key, prefixed so different limits count apart. The window starts
 * at a multiple of its length since the epoch, so a day's is a UTC day.
 */
export function counterLimiter(
  db: () => Promise<LibSQLDatabase>,
  prefix: string,
  requests: number,
  windowSeconds: number,
  options: CounterOptions = {},
): RateLimiter {
  const windowMs = windowSeconds * 1000;
  const now = options.now ?? Date.now;
  const sweep = options.sweep ?? (() => Math.random() < SWEEP_CHANCE);
  return {
    async limit(key, defer) {
      const at = now();
      const windowStart = Math.floor(at / windowMs) * windowMs;
      const count = async () => {
        const d = await db();
        const [row] = await d
          .insert(rateLimits)
          .values({ key: `${prefix}:${key}`, windowStart, count: 1, expiresAt: windowStart + windowMs })
          .onConflictDoUpdate({
            target: [rateLimits.key, rateLimits.windowStart],
            set: { count: sql`${rateLimits.count} + 1` },
          })
          .returning({ count: rateLimits.count });
        if (defer && sweep()) {
          defer(
            d
              .delete(rateLimits)
              .where(lt(rateLimits.expiresAt, at))
              .then(
                () => undefined,
                (err: unknown) => void Sentry.captureException(err),
              ),
          );
        }
        return must(row).count;
      };
      return { success: (await within(count(), options.timeoutMs)) <= requests };
    },
  };
}

const cache = new Map<string, RateLimiter | null>();

/**
 * A memoized limiter, or null without a database (fail open); in production `failClosed` gets
 * one that throws. libSQL has no timeout, so `timeoutMs` bounds the wait.
 */
export function getLimiter(
  prefix: string,
  requests: number,
  windowSeconds: number,
  options: { timeoutMs?: number; failClosed?: boolean } = {},
  env: Record<string, string | undefined> = process.env,
): RateLimiter | null {
  // Keyed on the full budget, so a reused prefix with another budget can't return the old limiter.
  const cacheKey = `${prefix}:${requests}:${windowSeconds}:${options.timeoutMs}:${options.failClosed}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) return cached;
  const limiter =
    connection(env) || (options.failClosed && env.VERCEL_ENV === 'production')
      ? counterLimiter(() => database(env), prefix, requests, windowSeconds, options)
      : null;
  cache.set(cacheKey, limiter);
  return limiter;
}

/**
 * The chat's spend (#339) in micro-dollars, per UTC month and day in `rate_limits`. Concurrent
 * questions can overshoot, accepted. Both methods throw if the database can't answer in
 * `timeoutMs`: fail closed.
 */
export interface SpendMeter {
  allowed: () => Promise<boolean>;
  add: (micros: number) => Promise<void>;
}

export function spendMeter(
  db: () => Promise<LibSQLDatabase>,
  prefix: string,
  budget: SpendBudget,
  options: { timeoutMs?: number; now?: () => number } = {},
): SpendMeter {
  const now = options.now ?? Date.now;
  const monthKey = `${prefix}:month`;
  const dayKey = `${prefix}:day`;
  return {
    async allowed() {
      const { month, day } = spendWindows(now());
      const read = async () => {
        const d = await db();
        return d
          .select({ key: rateLimits.key, count: rateLimits.count })
          .from(rateLimits)
          .where(
            or(
              and(eq(rateLimits.key, monthKey), eq(rateLimits.windowStart, month.start)),
              and(eq(rateLimits.key, dayKey), eq(rateLimits.windowStart, day.start)),
            ),
          );
      };
      const rows = await within(read(), options.timeoutMs);
      const spent = (key: string) => rows.find((row) => row.key === key)?.count ?? 0;
      return spent(monthKey) < budget.month && spent(dayKey) < budget.day;
    },
    async add(micros) {
      if (micros <= 0) return;
      const { month, day } = spendWindows(now());
      const d = await db();
      await d
        .insert(rateLimits)
        .values([
          { key: monthKey, windowStart: month.start, count: micros, expiresAt: month.end },
          { key: dayKey, windowStart: day.start, count: micros, expiresAt: day.end },
        ])
        .onConflictDoUpdate({
          target: [rateLimits.key, rateLimits.windowStart],
          set: { count: sql`${rateLimits.count} + excluded.count` },
        });
    },
  };
}

const meters = new Map<string, SpendMeter | null>();

/**
 * The spend meter, or null without a database. In production without one it is still built, so
 * reads throw and chat refuses.
 */
export function getSpendMeter(
  prefix: string,
  budget: SpendBudget,
  options: { timeoutMs?: number } = {},
  env: Record<string, string | undefined> = process.env,
): SpendMeter | null {
  const cacheKey = `${prefix}:${budget.month}:${budget.day}:${options.timeoutMs}`;
  const cached = meters.get(cacheKey);
  if (cached !== undefined) return cached;
  const meter =
    connection(env) || env.VERCEL_ENV === 'production'
      ? spendMeter(() => database(env), prefix, budget, options)
      : null;
  meters.set(cacheKey, meter);
  return meter;
}
