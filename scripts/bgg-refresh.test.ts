// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { bggInfo, games, ownerAwards, subGames } from '../api/_db/schema.ts';
import { testDb, type TestDb } from '../src/__tests__/helpers/testDb.ts';
import { recordEnvironment } from './db.ts';
import { checkInUrl, due, PER_BUILD, refresh, REFRESH_AFTER_MS } from './bgg-refresh.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;

describe('due', () => {
  it('takes the ids with no row first, then the oldest past 30 days, ten in all', () => {
    const rows = [
      { bggId: 1, fetchedAt: NOW - REFRESH_AFTER_MS - 5 },
      { bggId: 2, fetchedAt: NOW - REFRESH_AFTER_MS - 50 },
      { bggId: 3, fetchedAt: NOW - DAY },
      { bggId: 4, fetchedAt: 0 },
    ];
    expect(due([1, 2, 3, 4, 5], rows, NOW)).toEqual([5, 4, 2, 1]);
    const many = Array.from({ length: 30 }, (_, i) => i + 100);
    expect(due(many, [], NOW)).toHaveLength(PER_BUILD);
  });
});

describe('refresh', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await testDb();
    await recordEnvironment(db.db, 'production');
  });
  afterEach(() => db.close());

  const env = () => ({
    TURSO_DATABASE_URL: `file:${db.path}`,
    VERCEL: '1',
    VERCEL_ENV: 'production',
    VERCEL_GIT_COMMIT_REF: 'main',
  });
  const answer = (body: unknown) => Promise.resolve({ status: 200, text: () => Promise.resolve(JSON.stringify(body)) });
  const fetchLike = vi.fn(async (url: string) => {
    const id = Number(/objectid=(\d+)/.exec(url)?.[1]);
    if (id === 404) return { status: 404, text: () => Promise.resolve('') };
    if (url.includes('/dynamicinfo?')) return answer({ item: { stats: { avgweight: '2.5', numweights: '9' } } });
    return answer({ item: { name: `Game ${id}`, short_description: 'A line.', links: { boardgamehonor: [] } } });
  });
  const deps = () => ({ fetch: fetchLike, now: () => NOW, log: vi.fn() });
  /** Collection games with these BGG ids, as the import wrote them. */
  const own = (...ids: number[]) =>
    db.db.insert(games).values(
      ids.map((bggId) => ({
        id: `game-${bggId}`,
        name: `Game ${bggId}`,
        status: 'owned' as const,
        source: 'curated' as const,
        minPlayers: 1,
        maxPlayers: 4,
        minutes: 30,
        description: '',
        keywords: [],
        bggId,
      })),
    );

  it('runs in production builds only', async () => {
    await own(13);
    expect(await refresh({ ...env(), VERCEL_ENV: 'preview' }, undefined, deps())).toBe(
      'bgg-refresh: production builds only; skipped.',
    );
    expect(fetchLike).not.toHaveBeenCalled();
  });

  it('fills a missing row and refreshes a stale one, leaving a fresh one', async () => {
    await db.db.insert(bggInfo).values([
      { bggId: 13, name: 'Old', honours: [], fetchedAt: NOW - REFRESH_AFTER_MS - 1 },
      { bggId: 14, name: 'Fresh', honours: [], fetchedAt: NOW - DAY },
    ]);
    await own(13, 14, 15);
    expect(await refresh(env(), undefined, deps())).toBe('bgg-refresh: refreshed 2 of 2.');
    const rows = await db.db.select().from(bggInfo).orderBy(bggInfo.bggId);
    expect(rows.map((r) => [r.bggId, r.name, r.summary, r.weight, r.fetchedAt])).toEqual([
      [13, 'Game 13', 'A line.', 2.5, NOW],
      [14, 'Fresh', null, null, NOW - DAY],
      [15, 'Game 15', 'A line.', 2.5, NOW],
    ]);
  });

  it("asks about a wishlist game's id too, and logs a miss without failing", async () => {
    await db.db.insert(games).values({
      id: 'gone-missing',
      name: 'Gone Missing',
      status: 'wanted',
      source: 'owner',
      minPlayers: 1,
      maxPlayers: 4,
      minutes: 0,
      description: '',
      keywords: [],
      bggId: 404,
    });
    const d = deps();
    expect(await refresh(env(), undefined, d)).toBe('bgg-refresh: refreshed 0 of 1.');
    expect(d.log).toHaveBeenCalledWith("bgg-refresh: BoardGameGeek didn't answer for 404; the next build tries again.");
  });

  it("asks about the imported collection's ids, the games inside its games included", async () => {
    await db.db.insert(games).values({
      id: 'card-deck',
      name: 'Card Deck',
      status: 'owned',
      source: 'curated',
      minPlayers: 1,
      maxPlayers: 8,
      minutes: 45,
      description: '',
      keywords: [],
      bggId: 21,
    });
    await db.db.insert(subGames).values({
      gameId: 'card-deck',
      slug: 'euchre',
      position: 0,
      kind: 'card-game',
      name: 'Euchre',
      players: '4',
      minPlayers: 4,
      maxPlayers: 4,
      dur: '30 min',
      minutes: 30,
      short: 'Tricks.',
      video: 'Euchre',
      bggId: 22,
    });
    expect(await refresh(env(), undefined, deps())).toBe('bgg-refresh: refreshed 2 of 2.');
    expect((await db.db.select().from(bggInfo).orderBy(bggInfo.bggId)).map((r) => r.bggId)).toEqual([21, 22]);
  });

  it('moves a row BGG no longer answers for to the back, a day from being asked again', async () => {
    await db.db.insert(bggInfo).values({ bggId: 404, name: 'Gone', honours: [], fetchedAt: 0 });
    expect(await refresh(env(), undefined, deps())).toBe('bgg-refresh: refreshed 0 of 1.');
    const [row] = await db.db.select().from(bggInfo);
    expect(row.fetchedAt).toBe(NOW - REFRESH_AFTER_MS + DAY);
    expect(await refresh(env(), undefined, deps())).toBe('bgg-refresh: refreshed 0 of 0.');
  });

  it('gives an id with no row that BGG never answers for an empty one, so it rotates with the stale rows', async () => {
    // 404 is named by no game here, only by an award of the owner's.
    await own(13);
    await db.db.insert(ownerAwards).values({ bggId: 404, name: 'Dice Tower Best Game', year: 2010 });
    const d = deps();
    expect(await refresh(env(), undefined, d)).toBe('bgg-refresh: refreshed 1 of 2.');
    const [missing] = await db.db.select().from(bggInfo).where(eq(bggInfo.bggId, 404));
    expect(missing).toMatchObject({ name: 'BoardGameGeek 404', summary: null, weight: null, honours: [] });
    expect(missing.fetchedAt).toBe(NOW - REFRESH_AFTER_MS + DAY);
    // The next build doesn't ask again; a day later, it's one stale row among the rest.
    expect(await refresh(env(), undefined, d)).toBe('bgg-refresh: refreshed 0 of 0.');
    expect(await refresh(env(), undefined, { ...d, now: () => NOW + DAY + 1 })).toBe('bgg-refresh: refreshed 0 of 1.');
  });

  it('fills the rows of the editions that lend their honours, and of the games with the owner’s awards', async () => {
    await db.db
      .insert(bggInfo)
      .values({ bggId: 209418, name: 'Dominion', honours: [], honoursFrom: 36218, fetchedAt: NOW });
    await db.db.insert(ownerAwards).values({ bggId: 77, name: 'Dice Tower Best Game', year: 2010 });
    expect(await refresh(env(), undefined, deps())).toBe('bgg-refresh: refreshed 2 of 2.');
    expect((await db.db.select().from(bggInfo)).map((r) => r.bggId).sort((a, b) => a - b)).toEqual([77, 36218, 209418]);
  });

  it('never fails the build, even on a database that is not production’s', async () => {
    const other = await testDb();
    try {
      await recordEnvironment(other.db, 'preview');
      const out = await refresh({ ...env(), TURSO_DATABASE_URL: `file:${other.path}` }, undefined, deps());
      expect(out).toMatch(/^bgg-refresh: skipped \(.+\); the build goes on\.$/);
    } finally {
      other.close();
    }
  });

  describe('telling Sentry how the build went (#359)', () => {
    const DSN = 'https://abc123@o9.ingest.us.sentry.io/4511';
    const checkIns = () => fetchLike.mock.calls.map(([url]) => url).filter((url) => url.includes('/cron/'));

    it('checks in ok after a run that refreshed something', async () => {
      await own(13);
      await refresh({ ...env(), SENTRY_DSN: DSN }, undefined, deps());
      expect(checkIns()).toEqual(['https://o9.ingest.us.sentry.io/api/4511/cron/bgg-refresh/abc123/?status=ok']);
    });

    it('reads the browser DSN when the server has none', async () => {
      await refresh({ ...env(), VITE_SENTRY_DSN: DSN }, undefined, deps());
      expect(checkIns()).toHaveLength(1);
    });

    it('checks in ok when nothing was due', async () => {
      await refresh({ ...env(), SENTRY_DSN: DSN }, undefined, deps());
      expect(checkIns()).toEqual([expect.stringContaining('status=ok')]);
    });

    it('checks in error when ids were due and none was refreshed', async () => {
      await db.db.insert(games).values({
        id: 'gone',
        name: 'Gone',
        status: 'wanted',
        source: 'owner',
        minPlayers: 1,
        maxPlayers: 4,
        minutes: 0,
        description: '',
        keywords: [],
        bggId: 404,
      });
      await refresh({ ...env(), SENTRY_DSN: DSN }, undefined, deps());
      expect(checkIns()).toEqual([expect.stringContaining('status=error')]);
    });

    it('checks in error when the run is skipped', async () => {
      const other = await testDb();
      try {
        await recordEnvironment(other.db, 'preview');
        await refresh({ ...env(), SENTRY_DSN: DSN, TURSO_DATABASE_URL: `file:${other.path}` }, undefined, deps());
        expect(checkIns()).toEqual([expect.stringContaining('status=error')]);
      } finally {
        other.close();
      }
    });

    it('checks in nowhere but a production build, or without a DSN', async () => {
      await refresh({ ...env(), VERCEL_ENV: 'preview', SENTRY_DSN: DSN }, undefined, deps());
      await refresh(env(), undefined, deps());
      await refresh({ ...env(), SENTRY_DSN: 'not a dsn' }, undefined, deps());
      expect(checkIns()).toEqual([]);
    });

    it('never fails or holds up the build when Sentry cannot be reached', async () => {
      await own(13);
      const failing = vi.fn(async (url: string) => {
        if (url.includes('/cron/')) throw new Error('unreachable');
        return fetchLike(url);
      });
      expect(await refresh({ ...env(), SENTRY_DSN: DSN }, undefined, { ...deps(), fetch: failing })).toBe(
        'bgg-refresh: refreshed 1 of 1.',
      );
    });
  });
});

describe('checkInUrl', () => {
  it('is the monitor’s HTTP address, built from a DSN', () => {
    expect(checkInUrl('https://key@o1.ingest.sentry.io/22', 'error')).toBe(
      'https://o1.ingest.sentry.io/api/22/cron/bgg-refresh/key/?status=error',
    );
  });

  it.each([undefined, '', 'nope', 'https://o1.ingest.sentry.io/22', 'https://key@o1.ingest.sentry.io/'])(
    'is none for %j',
    (dsn) => {
      expect(checkInUrl(dsn, 'ok')).toBeUndefined();
    },
  );
});
