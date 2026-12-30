// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

// A failed run is reported through reportError; spied here so a test can see it without a Sentry client.
vi.mock('../../api/_lib/sentry.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/sentry')>()),
  reportError: vi.fn(async () => {}),
}));
import { eq } from 'drizzle-orm';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { fillInRuns } from '../../api/_db/schema';
import type { WorkResult } from '../../api/_lib/fillInWork';
import { fillInRun, forget, RUN_MS, startFillIn, type FillInDeps, type FillInWork } from '../../api/_resolvers/fillIn';
import { reportError } from '../../api/_lib/sentry';
import { removeGame } from '../../api/_resolvers/removal';
import { approveRulebook, rulebookReview, turnDownRulebook } from '../../api/_resolvers/rulebookReview';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { meanwhile } from './helpers/meanwhile';
import { curated, seed as seedRows } from './helpers/rows';

// Owner's Find, Approve, Suggest more (#391, #503) via the API over fake
// work: who may start, one run per game. Also run status, failures,
// cut-offs and removal.

const COLLECTION = seed.collection as CollectionGame[];
const START = `mutation($id: String!) { startFillIn(id: $id) { available state url jobs { name state summary } } }`;
const READ = `query($id: String!) { fillInRun(id: $id) { available state url jobs { name state summary } } }`;
const BASE = 'https://store1.public.blob.vercel-storage.com';

const found = (): WorkResult => ({
  jobs: [
    { name: 'find', state: 'succeeded', summary: 'Found: example.com, the publisher’s own site' },
    { name: 'preview', state: 'succeeded', summary: 'Ready to review: example.com' },
  ],
  review: {
    game: 'azul',
    pick: {
      url: 'https://example.com/azul.pdf',
      host: 'example.com',
      publisher: 'Plan B',
      source: 'publisher-list',
      game: { ok: true, note: 'Azul.' },
      edition: { ok: true, note: 'Current.' },
      english: { ok: true, note: 'English.' },
      complete: { ok: true, note: 'All.' },
      unreadable: false,
      pages: null,
      publisherSite: true,
      allOk: true,
    } as never,
    runnersUp: [],
    sourceWords: "The publisher's own site",
    size: 4,
    hash: 'abcdef012345',
  },
  pdfPath: 'fill-in/azul/n1.pdf',
});

type Work = { [K in keyof FillInWork]: ReturnType<typeof vi.fn<FillInWork[K]>> };

function fakeWork(): Work {
  return {
    find: vi.fn<FillInWork['find']>(() => Promise.resolve(found())),
    publish: vi.fn<FillInWork['publish']>(() =>
      Promise.resolve({
        jobs: [{ name: 'publish', state: 'succeeded', summary: 'Published: 4 bytes, indexed' }],
      }),
    ),
    tools: vi.fn<FillInWork['tools']>(() =>
      Promise.resolve({
        jobs: [{ name: 'tools', state: 'succeeded', summary: 'Suggested: 2 tools' }],
      }),
    ),
    dropPdf: vi.fn<FillInWork['dropPdf']>(async () => {}),
  };
}

let api: TestApi;
afterEach(() => {
  vi.mocked(reportError).mockClear();
  return api.close();
});

/** The API with the collection imported, the wishlist's SETI, and `work` as the run's work (none for a preview). */
async function withCollection(work: FillInWork | null = fakeWork(), now = () => 5000) {
  api = testApi((base) => ({ fillIn: { ...base.fillIn, work, blobBase: BASE, now } }));
  const db = await api.db();
  await importCollection(db, COLLECTION);
  await seedRows(db, { gameRows: [curated()] });
  return work as Work;
}

const asOwner = (query: string, variables: Record<string, unknown>) =>
  api.run(query, variables, { cookie: OWNER_COOKIE });
const codeOf = (res: Awaited<ReturnType<TestApi['run']>>) => res.errors[0]?.extensions?.code;
const rows = async () => (await api.db()).select().from(fillInRuns);
const settle = () => Promise.all(api.deferred);
/** Deps for calling the resolvers directly: the work, and a defer that collects what it keeps going. */
const deps = (db: Awaited<ReturnType<TestApi['db']>>, work: FillInWork | null, now = 5000) => {
  const kept: Promise<void>[] = [];
  const d: FillInDeps = {
    db: () => Promise.resolve(db),
    work,
    blobBase: BASE,
    defer: (w) => void kept.push(w),
    now: () => now,
  };
  return Object.assign(d, { settle: () => Promise.all(kept) });
};

describe('startFillIn', () => {
  it('claims the game, answers it running at once, then searches and keeps what it found', async () => {
    const work = await withCollection();
    const res = await asOwner(START, { id: 'azul' });
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({ startFillIn: { available: true, state: 'RUNNING', url: null, jobs: [] } });
    await settle();
    expect(work.find.mock.calls).toEqual([[{ id: 'azul', name: 'Azul' }]]);
    const [row] = await rows();
    expect(row).toMatchObject({ gameId: 'azul', startedAt: 5000, status: 'succeeded', pdfPath: 'fill-in/azul/n1.pdf' });
    expect(JSON.parse(row.jobs!)).toEqual(found().jobs);
    expect(JSON.parse(row.review!)).toMatchObject({ game: 'azul', hash: 'abcdef012345' });
  });

  it('runs only Suggest more when asked for it, leaving a search’s review alone', async () => {
    const work = await withCollection();
    const res = await asOwner(`mutation($id: String!) { startFillIn(id: $id, toolsOnly: true) { state } }`, {
      id: 'azul',
    });
    expect(res.errors).toEqual([]);
    await settle();
    expect(work.tools.mock.calls).toEqual([[{ id: 'azul', name: 'Azul' }]]);
    expect(work.find).not.toHaveBeenCalled();
    const [row] = await rows();
    expect(JSON.parse(row.jobs!)).toEqual([{ name: 'tools', state: 'succeeded', summary: 'Suggested: 2 tools' }]);
    expect(row).toMatchObject({ status: 'succeeded', review: null, pdfPath: null });
  });

  it('answers the run already going, and starts no other, on a second tap', async () => {
    const work = await withCollection();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    work.find.mockImplementation(async () => {
      await gate;
      return found();
    });
    await asOwner(START, { id: 'azul' });
    const again = await asOwner(START, { id: 'azul' });
    expect(again.data).toEqual({ startFillIn: { available: true, state: 'RUNNING', url: null, jobs: [] } });
    release();
    await settle();
    expect(work.find).toHaveBeenCalledTimes(1);
    expect(await rows()).toHaveLength(1);
  });

  it('starts a new search once the last one has ended, replacing the review and deleting its PDF', async () => {
    const work = await withCollection();
    await asOwner(START, { id: 'azul' });
    await settle();
    work.find.mockResolvedValue({
      jobs: [{ name: 'find', state: 'succeeded', summary: 'Nothing found: no rulebook turned up.' }],
    });
    const res = await asOwner(START, { id: 'azul' });
    expect(res.data).toMatchObject({ startFillIn: { state: 'RUNNING' } });
    await settle();
    expect(work.dropPdf.mock.calls).toEqual([['fill-in/azul/n1.pdf']]);
    expect(await rows()).toMatchObject([{ status: 'succeeded', review: null, pdfPath: null }]);
  });

  it('takes a run that never wrote its end for dead once it is older than RUN_MS', async () => {
    const work = await withCollection(fakeWork(), () => 5000 + RUN_MS);
    const db = await api.db();
    await db.insert(fillInRuns).values({ gameId: 'azul', startedAt: 5000, status: 'running' });
    // Just short of it, the run is still going and nothing starts.
    const early = deps(db, work, 5000 + RUN_MS - 1);
    expect(await startFillIn(early, 'azul')).toMatchObject({ state: 'running' });
    expect(work.find).not.toHaveBeenCalled();
    const late = deps(db, work, 5000 + RUN_MS);
    expect(await startFillIn(late, 'azul')).toMatchObject({ state: 'running' });
    await late.settle();
    expect(work.find).toHaveBeenCalledTimes(1);
  });

  it('ends a run whose work threw as failed, with a line that says no more, and reports it', async () => {
    const work = await withCollection();
    work.find.mockRejectedValue(new Error('Claude is down'));
    await asOwner(START, { id: 'azul' });
    await settle();
    expect((await asOwner(READ, { id: 'azul' })).data).toEqual({
      fillInRun: {
        available: true,
        state: 'FAILED',
        url: null,
        jobs: [{ name: 'find', state: 'FAILED', summary: 'The run failed before it could finish: try again' }],
      },
    });
    expect(vi.mocked(reportError).mock.calls[0]?.[0]).toBe('fill-in: the run for Azul (azul) failed');
  });

  it('names the part that threw: Suggest more, or the publish', async () => {
    const work = await withCollection();
    work.tools.mockRejectedValue(new Error('x'));
    await asOwner(`mutation($id: String!) { startFillIn(id: $id, toolsOnly: true) { state } }`, { id: 'azul' });
    await settle();
    expect(JSON.parse((await rows())[0].jobs!)).toMatchObject([{ name: 'tools', state: 'failed' }]);
    work.publish.mockRejectedValue(new Error('x'));
    const d = deps(await api.db(), work);
    await startFillIn(d, 'azul'); // a search first, so there is a review
    await d.settle();
    await (await import('../../api/_resolvers/fillIn')).start(d, 'azul', { part: 'publish' });
    await d.settle();
    expect(JSON.parse((await rows())[0].jobs!)).toMatchObject([{ name: 'publish', state: 'failed' }]);
  });

  it('writes the end only to its own claim: a game removed meanwhile loses its row, and the PDF is deleted', async () => {
    const work = await withCollection();
    work.find.mockImplementation(async () => {
      await removeGame({ db: api.db }, 'azul');
      return found();
    });
    await asOwner(START, { id: 'azul' });
    await settle();
    expect(await rows()).toEqual([]);
    expect(work.dropPdf.mock.calls).toEqual([['fill-in/azul/n1.pdf']]);
  });

  it('reports a PDF it could not delete, naming it, without failing', async () => {
    const work = await withCollection();
    work.dropPdf.mockRejectedValue(new Error('store down'));
    work.find.mockImplementation(async () => {
      await removeGame({ db: api.db }, 'azul');
      return found();
    });
    await asOwner(START, { id: 'azul' });
    await settle();
    const [label, err] = vi.mocked(reportError).mock.calls[0] as [string, Error];
    expect(label).toBe('fill-in: deleting a review PDF failed');
    expect(err.message).toBe('fill-in/azul/n1.pdf stayed in the store');
  });

  it('reports a run whose end could not be written, and deletes its PDF', async () => {
    const work = await withCollection();
    const db = await api.db();
    // The claim is an insert (the game has no row yet): only the run's end is an update.
    const broken = new Proxy(db, {
      get(target, key) {
        if (key === 'update') {
          return () => ({ set: () => ({ where: () => ({ returning: () => Promise.reject(new Error('db down')) }) }) });
        }
        return Reflect.get(target, key) as unknown;
      },
    });
    const d = deps(broken, work);
    await startFillIn(d, 'azul');
    await d.settle();
    expect(vi.mocked(reportError).mock.calls[0]?.[0]).toBe(
      'fill-in: writing the end of the run for Azul (azul) failed',
    );
    expect(work.dropPdf.mock.calls).toEqual([['fill-in/azul/n1.pdf']]);
  });

  it('answers the winner’s run when another tap claims the game between this one’s read and its claim', async () => {
    const work = await withCollection();
    const db = await api.db();
    await db.insert(fillInRuns).values({ gameId: 'azul', startedAt: 1, status: 'succeeded', jobs: '[]' });
    const racing = meanwhile(db, 'update', async () => {
      await db.update(fillInRuns).set({ startedAt: 2, status: 'running' }).where(eq(fillInRuns.gameId, 'azul'));
    });
    const d = deps(racing, work);
    expect(await startFillIn(d, 'azul')).toMatchObject({ state: 'running' });
    await d.settle();
    expect(work.find).not.toHaveBeenCalled();
  });

  it('answers a conflict, starting nothing, when the tap that won the claim has already ended its run', async () => {
    const work = await withCollection();
    const db = await api.db();
    await db.insert(fillInRuns).values({ gameId: 'azul', startedAt: 1, status: 'succeeded', jobs: '[]' });
    const racing = meanwhile(db, 'update', async () => {
      await db.update(fillInRuns).set({ startedAt: 2 }).where(eq(fillInRuns.gameId, 'azul'));
    });
    await expect(startFillIn(deps(racing, work), 'azul')).rejects.toMatchObject({
      message: 'Azul was just started or moved: look again',
      extensions: { code: 'GAME_MOVED' },
      status: 409,
    });
    expect(work.find).not.toHaveBeenCalled();
  });

  it('does the same when the other tap inserts the game’s first row', async () => {
    const work = await withCollection();
    const db = await api.db();
    const racing = meanwhile(db, 'insert', async () => {
      await db.insert(fillInRuns).values({ gameId: 'azul', startedAt: 1, status: 'running' });
    });
    expect(await startFillIn(deps(racing, work, 2), 'azul')).toMatchObject({ state: 'running' });
    expect(work.find).not.toHaveBeenCalled();
  });

  it('claims nothing for a game that was removed since it was read', async () => {
    const work = await withCollection();
    const db = await api.db();
    const racing = meanwhile(db, 'insert', async () => {
      await removeGame({ db: api.db }, 'azul');
    });
    await expect(startFillIn(deps(racing, work), 'azul')).rejects.toMatchObject({ status: 404 });
    expect(work.find).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });

  it('starts a run for a wishlist game (#456), and refuses a removed one and one that is gone', async () => {
    const work = await withCollection();
    expect((await asOwner(START, { id: 'seti' })).errors).toEqual([]);
    await settle();
    expect(work.find).toHaveBeenCalledTimes(1);
    await removeGame({ db: api.db }, 'azul');
    expect(codeOf(await asOwner(START, { id: 'azul' }))).toBe('NOT_FOUND');
    expect((await asOwner(START, { id: 'nope' })).errors).not.toEqual([]);
  });

  it('is refused for anyone but the owner', async () => {
    const work = await withCollection();
    const res = await api.run(START, { id: 'azul' });
    expect(codeOf(res)).toBe('FORBIDDEN');
    expect(work.find).not.toHaveBeenCalled();
  });

  it('is refused where the deployment can’t do the work (a preview), saying so in words, and never a 500', async () => {
    await withCollection(null);
    const res = await asOwner(START, { id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([503, 'NOT_AVAILABLE']);
    expect(res.errors[0].message).toBe('Searching and checking run only on the live site');
    expect(await rows()).toEqual([]);
  });
});

describe('every fill-in operation', () => {
  const REVIEW_Q = `query($id: String!) { rulebookReview(id: $id) { waiting } }`;
  const APPROVE_M = `mutation($id: String!, $hash: String!) { approveRulebook(id: $id, hash: $hash) { state } }`;
  const TURN_DOWN_M = `mutation($id: String!, $hash: String!) { turnDownRulebook(id: $id, hash: $hash) { state } }`;
  const vars = { id: 'azul', hash: 'abcdef012345' };

  it.each([
    ['startFillIn', START],
    ['fillInRun', READ],
    ['rulebookReview', REVIEW_Q],
    ['approveRulebook', APPROVE_M],
    ['turnDownRulebook', TURN_DOWN_M],
  ])('%s is the owner’s alone, and only as JSON, starting no work', async (_, query) => {
    const work = await withCollection();
    const anyone = await api.run(query, vars);
    expect([anyone.status, codeOf(anyone)]).toEqual([403, 'FORBIDDEN']);
    const form = await api.run(query, vars, { cookie: OWNER_COOKIE, contentType: 'text/plain' });
    expect(form.status).toBe(415);
    expect(work.find).not.toHaveBeenCalled();
    expect(work.publish).not.toHaveBeenCalled();
    expect(work.tools).not.toHaveBeenCalled();
  });
});

describe('fillInRun', () => {
  it('is none for a game with no run, and for a row from GitHub’s time (no status)', async () => {
    await withCollection();
    expect((await asOwner(READ, { id: 'azul' })).data).toEqual({
      fillInRun: { available: true, state: 'NONE', url: null, jobs: [] },
    });
    await (await api.db()).insert(fillInRuns).values({ gameId: 'azul', runId: 7, startedAt: 1 });
    expect((await asOwner(READ, { id: 'azul' })).data).toMatchObject({ fillInRun: { state: 'NONE' } });
  });

  it('says a run going is running, without its jobs', async () => {
    await withCollection();
    await (await api.db()).insert(fillInRuns).values({ gameId: 'azul', startedAt: 5000, status: 'running' });
    expect((await asOwner(READ, { id: 'azul' })).data).toMatchObject({ fillInRun: { state: 'RUNNING', jobs: [] } });
  });

  it('gives an ended run’s state with each job’s state and result line, skipping any it can’t read', async () => {
    await withCollection();
    const jobs = [
      { name: 'find', state: 'succeeded', summary: 'Found: example.com' },
      { name: 'preview', state: 'failed', summary: 'No preview: example.com wouldn’t give the PDF.' },
      { name: 'bad', state: 'running', summary: 'x' },
      { name: 3, state: 'failed', summary: 'x' },
      null,
    ];
    await (
      await api.db()
    )
      .insert(fillInRuns)
      .values({ gameId: 'azul', startedAt: 1, status: 'failed', jobs: JSON.stringify(jobs) });
    expect((await asOwner(READ, { id: 'azul' })).data).toEqual({
      fillInRun: {
        available: true,
        state: 'FAILED',
        url: null,
        jobs: [
          { name: 'find', state: 'SUCCEEDED', summary: 'Found: example.com' },
          { name: 'preview', state: 'FAILED', summary: 'No preview: example.com wouldn’t give the PDF.' },
        ],
      },
    });
  });

  it.each([['not json'], ['{"a":1}'], [null]])('reads jobs of %s as none', async (jobs) => {
    await withCollection();
    await (await api.db()).insert(fillInRuns).values({ gameId: 'azul', startedAt: 1, status: 'succeeded', jobs });
    expect((await asOwner(READ, { id: 'azul' })).data).toMatchObject({ fillInRun: { state: 'SUCCEEDED', jobs: [] } });
  });

  it('says a run that never wrote its end failed once it is older than RUN_MS, by the deployment’s clock', async () => {
    await withCollection(fakeWork(), () => 5000 + RUN_MS);
    await (await api.db()).insert(fillInRuns).values({ gameId: 'azul', startedAt: 5000, status: 'running' });
    expect((await asOwner(READ, { id: 'azul' })).data).toMatchObject({
      fillInRun: { state: 'FAILED', jobs: [{ name: 'find', state: 'FAILED' }] },
    });
  });

  it('reads by the real clock where the deployment has none', async () => {
    const work = await withCollection();
    const d = { db: async () => await api.db(), work, blobBase: BASE, defer: () => {} } as FillInDeps;
    await (await api.db()).insert(fillInRuns).values({ gameId: 'azul', startedAt: Date.now(), status: 'running' });
    expect(await fillInRun(d, 'azul')).toMatchObject({ state: 'running' });
  });

  it('says where there is no work that the run only runs on the live site, without reading anything', async () => {
    await withCollection(null);
    expect((await asOwner(READ, { id: 'azul' })).data).toEqual({
      fillInRun: { available: false, state: 'NONE', url: null, jobs: [] },
    });
  });

  it('is refused for a removed game, and read for a wishlist one (#456)', async () => {
    await withCollection();
    expect((await asOwner(READ, { id: 'seti' })).errors).toEqual([]);
    await removeGame({ db: api.db }, 'azul');
    expect((await asOwner(READ, { id: 'azul' })).errors).not.toEqual([]);
  });

  it('keeps a row’s game: a run for another game is not read for this one', async () => {
    await withCollection();
    await (await api.db()).insert(fillInRuns).values({ gameId: 'seti', startedAt: 1, status: 'succeeded', jobs: '[]' });
    expect((await asOwner(READ, { id: 'azul' })).data).toMatchObject({ fillInRun: { state: 'NONE' } });
  });
});

describe('forget', () => {
  it('deletes the row and the PDF of a run that has ended, and answers no run', async () => {
    const work = await withCollection();
    const db = await api.db();
    await db
      .insert(fillInRuns)
      .values({ gameId: 'azul', startedAt: 1, status: 'succeeded', pdfPath: 'fill-in/azul/n.pdf' });
    expect(await forget(deps(db, work), 'azul')).toMatchObject({ state: 'none', available: true });
    expect(await rows()).toEqual([]);
    expect(work.dropPdf.mock.calls).toEqual([['fill-in/azul/n.pdf']]);
  });

  it('refuses while a run is going, and is fine with no row at all', async () => {
    const work = await withCollection();
    const db = await api.db();
    expect(await forget(deps(db, work), 'azul')).toMatchObject({ state: 'none' });
    await db.insert(fillInRuns).values({ gameId: 'azul', startedAt: 5000, status: 'running' });
    await expect(forget(deps(db, work), 'azul')).rejects.toMatchObject({
      extensions: { code: 'GAME_MOVED' },
      status: 409,
    });
    expect(await rows()).toHaveLength(1);
  });

  it('deletes no PDF when the row it read was replaced meanwhile, and is refused where there is no work', async () => {
    const work = await withCollection();
    const db = await api.db();
    await db
      .insert(fillInRuns)
      .values({ gameId: 'azul', startedAt: 1, status: 'succeeded', pdfPath: 'fill-in/azul/n.pdf' });
    const racing = meanwhile(db, 'delete' as never, async () => {
      await db.update(fillInRuns).set({ startedAt: 2 }).where(eq(fillInRuns.gameId, 'azul'));
    });
    await forget(deps(racing, work), 'azul');
    expect(work.dropPdf).not.toHaveBeenCalled();
    await expect(forget(deps(db, null), 'azul')).rejects.toMatchObject({ extensions: { code: 'NOT_AVAILABLE' } });
  });
});

describe('the rulebook review', () => {
  const REVIEW = JSON.stringify(found().review);

  async function reviewed(over: Partial<typeof fillInRuns.$inferInsert> = {}) {
    const work = await withCollection();
    const db = await api.db();
    await db.insert(fillInRuns).values({
      gameId: 'azul',
      startedAt: 1,
      status: 'succeeded',
      jobs: '[]',
      review: REVIEW,
      pdfPath: 'fill-in/azul/n1.pdf',
      ...over,
    });
    return { work, db };
  }

  it('shows what the search left, with the PDF’s address built from the store’s and the row’s path', async () => {
    const { work, db } = await reviewed();
    const answer = await rulebookReview(deps(db, work), 'azul');
    expect(answer).toMatchObject({
      waiting: true,
      url: 'https://example.com/azul.pdf',
      host: 'example.com',
      publisher: 'Plan B',
      size: 4,
      hash: 'abcdef012345',
      pdfUrl: `${BASE}/fill-in/azul/n1.pdf`,
    });
    expect(answer.checks.map((c) => c.label)).toEqual([
      'Source',
      'Right game',
      'Right edition',
      'English',
      'Full rules',
    ]);
    expect(answer.checks[0]).toEqual({ label: 'Source', ok: true, note: 'Publisher' });
  });

  it('says what Claude could not read, in place of the checks it could not make', async () => {
    const review = JSON.parse(REVIEW) as { pick: Record<string, unknown> };
    review.pick.unreadable = true;
    review.pick.source = 'elsewhere';
    const { work, db } = await reviewed({ review: JSON.stringify(review) });
    const answer = await rulebookReview(deps(db, work), 'azul');
    expect(answer.checks.map((c) => c.label)).toEqual(['Source', 'Right game', 'Opened by Claude']);
    expect(answer.checks[0]).toMatchObject({ ok: false, note: "The publisher's own site, example.com" });
  });

  it.each([
    ['a run that failed', { status: 'failed' as const }],
    ['a run going', { status: 'running' as const }],
    ['no review', { review: null }],
    ['no PDF', { pdfPath: null }],
    ['a review that isn’t JSON', { review: 'nope' }],
    ['a review of the wrong shape', { review: '{"game":"azul"}' }],
    ['a review for another game', { review: REVIEW.replace('"game":"azul"', '"game":"seti"') }],
  ])('waits for nothing on %s', async (_why, over) => {
    const { work, db } = await reviewed(over);
    expect(await rulebookReview(deps(db, work), 'azul')).toMatchObject({ waiting: false, pdfUrl: null });
  });

  it('waits for nothing where there is no work or no store', async () => {
    const { work, db } = await reviewed();
    expect(await rulebookReview({ ...deps(db, null) }, 'azul')).toMatchObject({ waiting: false });
    expect(await rulebookReview({ ...deps(db, work), blobBase: null }, 'azul')).toMatchObject({ waiting: false });
  });

  it('approves the review the owner saw: the publish starts on the game’s own row, and the review is gone once it is published', async () => {
    const { work, db } = await reviewed();
    const d = deps(db, work);
    expect(await approveRulebook(d, 'azul', 'abcdef012345')).toMatchObject({ state: 'running' });
    await d.settle();
    expect(work.publish.mock.calls).toEqual([[{ id: 'azul', name: 'Azul' }, REVIEW, 'fill-in/azul/n1.pdf']]);
    expect(await rows()).toMatchObject([{ status: 'succeeded', review: null, pdfPath: null }]);
    expect(work.dropPdf.mock.calls).toEqual([['fill-in/azul/n1.pdf']]);
  });

  it('closes the review when the publish failed, dropping its PDF, so the box asks for a new search', async () => {
    const { work, db } = await reviewed();
    work.publish.mockResolvedValue({
      jobs: [{ name: 'publish', state: 'failed', summary: 'Not published: the PDF was refused' }],
    });
    const d = deps(db, work);
    await approveRulebook(d, 'azul', 'abcdef012345');
    await d.settle();
    expect(await rows()).toMatchObject([{ status: 'failed', review: null, pdfPath: null }]);
    expect(work.dropPdf.mock.calls).toEqual([['fill-in/azul/n1.pdf']]);
  });

  it('refuses a tap that names another PDF than the one under review, settling nothing', async () => {
    const { work, db } = await reviewed();
    for (const settle of [approveRulebook, turnDownRulebook]) {
      await expect(settle(deps(db, work), 'azul', 'ffffffffffff')).rejects.toMatchObject({
        message: "Azul's rulebook review isn't there any more: search again",
        extensions: { code: 'REVIEW_GONE' },
        status: 409,
      });
    }
    expect(work.publish).not.toHaveBeenCalled();
    expect(await rows()).toHaveLength(1);
  });

  it('turns the review down: its row and PDF go, and nothing starts', async () => {
    const { work, db } = await reviewed();
    expect(await turnDownRulebook(deps(db, work), 'azul', 'abcdef012345')).toMatchObject({ state: 'none' });
    expect(await rows()).toEqual([]);
    expect(work.dropPdf.mock.calls).toEqual([['fill-in/azul/n1.pdf']]);
    expect(work.publish).not.toHaveBeenCalled();
  });
});
