// @vitest-environment node
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { sql } from 'drizzle-orm';

vi.mock('@sentry/node', () => ({
  captureException: vi.fn(),
  logger: { info: vi.fn() },
  startSpan: (_options: unknown, callback: () => unknown) => callback(),
}));

import * as Sentry from '@sentry/node';
import {
  clientIp,
  counterLimiter,
  getLimiter,
  getSpendMeter,
  rateLimitRefusal,
  spendMeter,
  type RateLimiter,
} from '../../api/_lib/rateLimit';
import { testDb, type TestDb } from './helpers/testDb';

const reqWith = (headers: Record<string, string | string[] | undefined>, remote?: string) => ({
  headers,
  socket: remote ? { remoteAddress: remote } : undefined,
});

const rowsOf = (db: TestDb) =>
  db.db.all<{ key: string; window_start: number; count: number; expires_at: number }>(
    sql`SELECT * FROM rate_limits ORDER BY key, window_start`,
  );

describe('clientIp', () => {
  it('prefers x-real-ip (the value Vercel sets and the client cannot spoof)', () => {
    expect(clientIp(reqWith({ 'x-real-ip': '9.9.9.9', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }))).toBe('9.9.9.9');
  });

  it('takes the LAST (trusted) hop of x-forwarded-for, not the client-most first', () => {
    expect(clientIp(reqWith({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }))).toBe('5.6.7.8');
  });

  it('handles the array header form by taking the last entry', () => {
    expect(clientIp(reqWith({ 'x-forwarded-for': ['9.9.9.9', '8.8.8.8'] }))).toBe('8.8.8.8');
  });

  it('trims x-real-ip, and skips one that is only blanks', () => {
    expect(clientIp(reqWith({ 'x-real-ip': ' 9.9.9.9 ' }))).toBe('9.9.9.9');
    expect(clientIp(reqWith({ 'x-real-ip': '   ', 'x-forwarded-for': '1.1.1.1' }))).toBe('1.1.1.1');
  });

  it('falls back to socket remoteAddress, then to "unknown"', () => {
    expect(clientIp(reqWith({}, '10.0.0.1'))).toBe('10.0.0.1');
    expect(clientIp(reqWith({}))).toBe('unknown');
  });
});

describe('rateLimitRefusal', () => {
  beforeEach(() => vi.mocked(Sentry.captureException).mockClear());
  const throwing = (boom: Error): RateLimiter => ({
    limit: vi.fn(() => {
      return Promise.reject(boom);
    }),
  });

  it('allows when the limiter is null (fail open), even failing closed', async () => {
    expect(await rateLimitRefusal(null, '1.1.1.1', { name: 'test' })).toBeNull();
    expect(await rateLimitRefusal(null, '1.1.1.1', { name: 'test', failClosed: true })).toBeNull();
  });

  it('counts against the key it is given and allows when the limiter reports success', async () => {
    const limiter: RateLimiter = { limit: vi.fn(() => Promise.resolve({ success: true })) };
    expect(await rateLimitRefusal(limiter, '1.1.1.1', { name: 'test' })).toBeNull();
    expect(await rateLimitRefusal(limiter, 'global', { name: 'test', failClosed: true })).toBeNull();
    expect(limiter.limit).toHaveBeenNthCalledWith(1, '1.1.1.1', undefined);
    expect(limiter.limit).toHaveBeenNthCalledWith(2, 'global', undefined);
  });

  it('refuses with a 429 when the limiter reports failure, in its own words when given some', async () => {
    const limiter: RateLimiter = { limit: vi.fn(() => Promise.resolve({ success: false })) };
    expect(await rateLimitRefusal(limiter, 'k', { name: 'test' })).toEqual({
      status: 429,
      error: 'Too many requests. Please slow down.',
    });
    const refusal = { error: 'Done for today.', code: 'DAILY_LIMIT' };
    expect(await rateLimitRefusal(limiter, 'k', { name: 'test', refusal })).toEqual({ status: 429, ...refusal });
  });

  it("logs each 429 under its limiter's name, and nothing for a request let through (#356)", async () => {
    vi.mocked(Sentry.logger.info).mockClear();
    const open: RateLimiter = { limit: () => Promise.resolve({ success: true }) };
    const spent: RateLimiter = { limit: () => Promise.resolve({ success: false }) };
    await rateLimitRefusal(open, 'k', { name: 'votes' });
    expect(Sentry.logger.info).not.toHaveBeenCalled();
    await rateLimitRefusal(spent, 'k', { name: 'votes' });
    expect(vi.mocked(Sentry.logger.info).mock.calls).toEqual([['rate limit refused', { limiter: 'votes' }]]);
  });

  it('fails open when the limiter throws, but reports it to Sentry', async () => {
    const boom = new Error('database down');
    expect(await rateLimitRefusal(throwing(boom), 'k', { name: 'test' })).toBeNull();
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(boom);
  });

  it('fails closed with a 503 when asked to and the limiter throws, still reporting it', async () => {
    const boom = new Error('database down');
    expect(await rateLimitRefusal(throwing(boom), 'k', { name: 'test', failClosed: true })).toEqual({
      status: 503,
      error: 'Temporarily unavailable. Please try again later.',
    });
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(boom);
  });

  it("passes the request's defer on to the limiter, for its sweep", async () => {
    const limiter: RateLimiter = { limit: vi.fn(() => Promise.resolve({ success: true })) };
    const defer = vi.fn();
    await rateLimitRefusal(limiter, 'k', { name: 'test', defer });
    expect(limiter.limit).toHaveBeenCalledWith('k', defer);
  });
});

describe('counterLimiter', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await testDb();
  });
  afterEach(() => db.close());

  const DAY = 86_400_000;
  const rows = () => rowsOf(db);

  it('allows up to the limit in a window, then refuses, counting each key apart', async () => {
    const limiter = counterLimiter(() => Promise.resolve(db.db), 'votes', 2, 60, {
      now: () => 61_000,
      sweep: () => false,
    });
    expect(await limiter.limit('1.1.1.1')).toEqual({ success: true });
    expect(await limiter.limit('1.1.1.1')).toEqual({ success: true });
    expect(await limiter.limit('1.1.1.1')).toEqual({ success: false });
    expect(await limiter.limit('2.2.2.2')).toEqual({ success: true });
    expect(await rows()).toEqual([
      { key: 'votes:1.1.1.1', window_start: 60_000, count: 3, expires_at: 120_000 },
      { key: 'votes:2.2.2.2', window_start: 60_000, count: 1, expires_at: 120_000 },
    ]);
  });

  it('starts a fresh count when the fixed window turns over, a UTC day for a daily limit', async () => {
    let at = 2 * DAY - 1;
    const limiter = counterLimiter(() => Promise.resolve(db.db), 'chat-global', 1, 86_400, {
      now: () => at,
      sweep: () => false,
    });
    expect(await limiter.limit('global')).toEqual({ success: true });
    expect(await limiter.limit('global')).toEqual({ success: false });
    at = 2 * DAY;
    expect(await limiter.limit('global')).toEqual({ success: true });
    expect((await rows()).map((r) => r.window_start)).toEqual([DAY, 2 * DAY]);
  });

  it('sweeps expired rows after the answer, only when the request can defer it and the dice say so', async () => {
    let at = 0;
    let sweep = false;
    const limiter = counterLimiter(() => Promise.resolve(db.db), 'votes', 5, 60, { now: () => at, sweep: () => sweep });
    await limiter.limit('a');
    at = 120_001;
    const deferred: Promise<void>[] = [];
    const defer = (work: Promise<void>) => void deferred.push(work);
    await limiter.limit('b', defer);
    expect(deferred).toHaveLength(0);
    sweep = true;
    await limiter.limit('b');
    expect((await rows()).map((r) => r.key)).toEqual(['votes:a', 'votes:b']);
    await limiter.limit('b', defer);
    await Promise.all(deferred);
    expect((await rows()).map((r) => r.key)).toEqual(['votes:b']);
  });

  it('throws when the database does not answer in time, so a fail-closed caller refuses', async () => {
    vi.useFakeTimers();
    const limiter = counterLimiter(() => new Promise<never>(() => {}), 'chat-global', 5, 86_400, { timeoutMs: 2000 });
    const refused = rateLimitRefusal(limiter, 'global', { name: 'test', failClosed: true });
    await vi.advanceTimersByTimeAsync(2000);
    expect(await refused).toMatchObject({ status: 503 });
    vi.useRealTimers();
  });

  it('waits as long as the database takes when no timeout is set', async () => {
    vi.useFakeTimers();
    try {
      let answer!: () => void;
      const ready = new Promise<void>((resolve) => (answer = resolve));
      const limiter = counterLimiter(
        async () => {
          await ready;
          return db.db;
        },
        'votes',
        5,
        60,
      );
      const result = limiter.limit('k');
      await vi.advanceTimersByTimeAsync(3_600_000);
      answer();
      expect(await result).toEqual({ success: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves no timer running once the count has answered within its timeout', async () => {
    vi.useFakeTimers();
    try {
      const limiter = counterLimiter(() => Promise.resolve(db.db), 'votes', 5, 60, { timeoutMs: 2000 });
      expect(await limiter.limit('k')).toEqual({ success: true });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sweeps about one request in 50 by default', async () => {
    const random = vi.spyOn(Math, 'random');
    try {
      const limiter = counterLimiter(() => Promise.resolve(db.db), 'votes', 5, 60);
      const swept = async (roll: number) => {
        random.mockReturnValue(roll);
        const deferred: Promise<void>[] = [];
        await limiter.limit('k', (work) => void deferred.push(work));
        await Promise.all(deferred);
        return deferred.length;
      };
      expect(await swept(0)).toBe(1);
      expect(await swept(0.0199)).toBe(1);
      expect(await swept(0.02)).toBe(0);
      expect(await swept(0.5)).toBe(0);
    } finally {
      random.mockRestore();
    }
  });

  it('reports a failed sweep to Sentry without failing the request', async () => {
    vi.mocked(Sentry.captureException).mockClear();
    const boom = new Error('sweep failed');
    const d = {
      insert: (...args: Parameters<TestDb['db']['insert']>) => db.db.insert(...args),
      delete: () => ({ where: () => Promise.reject(boom) }),
    } as unknown as TestDb['db'];
    const limiter = counterLimiter(() => Promise.resolve(d), 'votes', 5, 60, { sweep: () => true });
    const deferred: Promise<void>[] = [];
    expect(await limiter.limit('k', (work) => void deferred.push(work))).toEqual({ success: true });
    await Promise.all(deferred);
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(boom);
  });

  it('throws what the database throws, which a fail-open caller lets through', async () => {
    const limiter = counterLimiter(() => Promise.reject(new Error('no database configured')), 'votes', 5, 60);
    expect(await rateLimitRefusal(limiter, 'k', { name: 'test' })).toBeNull();
    expect(await rateLimitRefusal(limiter, 'k', { name: 'test', failClosed: true })).toMatchObject({ status: 503 });
  });
});

describe('getLimiter', () => {
  it('returns null with no database configured outside production, so callers fail open', () => {
    expect(getLimiter('test-absent', 10, 60, {}, {})).toBeNull();
    expect(getLimiter('test-preview', 10, 60, {}, { VERCEL_ENV: 'preview' })).toBeNull();
  });

  it('builds a limiter for a configured database, and a fail-closed one in production even without one', () => {
    expect(typeof getLimiter('test-present', 10, 60, {}, { DEV_DB_PATH: '/tmp/x.db' })?.limit).toBe('function');
    expect(getLimiter('test-production', 10, 60, { failClosed: true }, { VERCEL_ENV: 'production' })).not.toBeNull();
    // Only production builds one for no database.
    expect(getLimiter('test-preview-closed', 10, 60, { failClosed: true }, { VERCEL_ENV: 'preview' })).toBeNull();
    // A fail-open one has nothing to refuse, so none is built.
    expect(getLimiter('test-production-open', 10, 60, {}, { VERCEL_ENV: 'production' })).toBeNull();
  });

  it("counts on the deployment's own database, which a production one without refuses", async () => {
    const limiter = getLimiter('test-no-db', 10, 60, { failClosed: true }, { VERCEL_ENV: 'production' });
    await expect(limiter!.limit('k')).rejects.toThrow('no database configured');
  });

  it('memoizes per (prefix, budget): same budget reuses, different budget does not', () => {
    const env = { DEV_DB_PATH: '/tmp/x.db' };
    const a = getLimiter('test-memo', 10, 60, {}, env);
    expect(getLimiter('test-memo', 10, 60, {}, env)).toBe(a);
    expect(getLimiter('test-memo', 99, 1, {}, env)).not.toBe(a);
    expect(getLimiter('test-memo', 10, 60, { timeoutMs: 2000 }, env)).not.toBe(a);
  });
});

describe('spendMeter', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await testDb();
  });
  afterEach(() => db.close());

  const rows = () => rowsOf(db);
  // 2026-11-30 12:00 UTC, and the next day, the first of a new month.
  const NOV_30 = Date.UTC(2026, 10, 30, 12);
  const DEC_1 = Date.UTC(2026, 11, 1, 12);

  it("adds each charge to the month's row and the day's, each expiring with its window", async () => {
    const meter = spendMeter(
      () => Promise.resolve(db.db),
      'chat-spend',
      { month: 1000, day: 250 },
      { now: () => NOV_30 },
    );
    await meter.add(100);
    await meter.add(40);
    expect(await rows()).toEqual([
      { key: 'chat-spend:day', window_start: Date.UTC(2026, 10, 30), count: 140, expires_at: Date.UTC(2026, 11, 1) },
      { key: 'chat-spend:month', window_start: Date.UTC(2026, 10, 1), count: 140, expires_at: Date.UTC(2026, 11, 1) },
    ]);
  });

  it("refuses once the day's ceiling is reached, and again allows the next day", async () => {
    let at = NOV_30;
    const meter = spendMeter(() => Promise.resolve(db.db), 'chat-spend', { month: 1000, day: 250 }, { now: () => at });
    expect(await meter.allowed()).toBe(true);
    await meter.add(249);
    expect(await meter.allowed()).toBe(true);
    await meter.add(1);
    expect(await meter.allowed()).toBe(false);
    at = DEC_1;
    expect(await meter.allowed()).toBe(true);
  });

  it("refuses once the month's budget is reached, though each day stayed under its ceiling", async () => {
    let at = Date.UTC(2026, 10, 1, 12);
    const meter = spendMeter(() => Promise.resolve(db.db), 'chat-spend', { month: 500, day: 250 }, { now: () => at });
    await meter.add(200);
    at += 86_400_000;
    await meter.add(200);
    at += 86_400_000;
    expect(await meter.allowed()).toBe(true);
    await meter.add(100);
    expect(await meter.allowed()).toBe(false);
    at = DEC_1;
    expect(await meter.allowed()).toBe(true);
  });

  it('charges nothing for a cost of nothing', async () => {
    const meter = spendMeter(() => Promise.resolve(db.db), 'chat-spend', { month: 1, day: 1 }, { now: () => NOV_30 });
    await meter.add(0);
    expect(await rows()).toEqual([]);
  });

  it('leaves no timer running once a read has answered within its timeout', async () => {
    vi.useFakeTimers();
    try {
      const meter = spendMeter(() => Promise.resolve(db.db), 'chat-spend', { month: 1, day: 1 }, { timeoutMs: 2000 });
      expect(await meter.allowed()).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('throws when the database does not answer within its timeout, so the caller fails closed', async () => {
    vi.useFakeTimers();
    try {
      const meter = spendMeter(
        () => new Promise<never>(() => {}),
        'chat-spend',
        { month: 1, day: 1 },
        { timeoutMs: 2000 },
      );
      const checking = expect(meter.allowed()).rejects.toThrow('rate limiter timed out after 2000 ms');
      await vi.advanceTimersByTimeAsync(2000);
      await checking;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('getSpendMeter', () => {
  it('returns null with no database configured outside production, and builds one in production even without one', () => {
    const budget = { month: 10, day: 2 };
    expect(getSpendMeter('test-spend-absent', budget, {}, {})).toBeNull();
    expect(getSpendMeter('test-spend-preview', budget, {}, { VERCEL_ENV: 'preview' })).toBeNull();
    expect(getSpendMeter('test-spend-present', budget, {}, { DEV_DB_PATH: '/tmp/x.db' })).not.toBeNull();
    expect(getSpendMeter('test-spend-production', budget, {}, { VERCEL_ENV: 'production' })).not.toBeNull();
  });

  it("reads the deployment's own database, which a production one without refuses", async () => {
    const meter = getSpendMeter('test-spend-no-db', { month: 10, day: 2 }, {}, { VERCEL_ENV: 'production' });
    await expect(meter!.allowed()).rejects.toThrow('no database configured');
  });

  it('memoizes per (prefix, budget)', () => {
    const env = { DEV_DB_PATH: '/tmp/x.db' };
    const a = getSpendMeter('test-spend-memo', { month: 10, day: 2 }, {}, env);
    expect(getSpendMeter('test-spend-memo', { month: 10, day: 2 }, {}, env)).toBe(a);
    expect(getSpendMeter('test-spend-memo', { month: 20, day: 5 }, {}, env)).not.toBe(a);
  });
});
