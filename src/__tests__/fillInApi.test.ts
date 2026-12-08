// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

// A failed cancel is reported through reportError; spied here so a test can see it without a Sentry client.
vi.mock('../../api/_lib/sentry.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/sentry')>()),
  reportError: vi.fn(async () => {}),
}));
import { eq } from 'drizzle-orm';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { fillInRuns, games } from '../../api/_db/schema';
import { GithubError, githubClient, type GithubDeps, type JobInfo, type RunInfo } from '../../api/_lib/github';
import { CLAIM_MS, fillInRun, forget, startFillIn, type FillInDeps } from '../../api/_resolvers/fillIn';
import { reportError } from '../../api/_lib/sentry';
import { removeGame } from '../../api/_resolvers/removal';
import { approveRulebook, rulebookReview } from '../../api/_resolvers/rulebookReview';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { meanwhile } from './helpers/meanwhile';
import { curated, seed as seedRows } from './helpers/rows';
import { zipOf } from './helpers/zip';

// The owner's Fill in button (#391) through the whole API over a fake
// GitHub: who may start a run, one run per game at a time, a dispatch that
// fails, a game removed meanwhile, and what the query reads of a run.

const COLLECTION = seed.collection as CollectionGame[];
const START = `mutation($id: String!) { startFillIn(id: $id) { available state url jobs { name state summary } } }`;
const READ = `query($id: String!) { fillInRun(id: $id) { available state url jobs { name state summary } } }`;
const RUN_URL = (id: number) => `https://github.com/jbhirsh/BoardGames/actions/runs/${id}`;

type Fake = { [K in keyof GithubDeps]: ReturnType<typeof vi.fn<GithubDeps[K]>> };

/** A GitHub where each dispatch starts the next run, which `runs` says how stands. */
function fakeGithub(runs: Map<number, RunInfo | null> = new Map(), jobs: JobInfo[] = []): Fake & { next: number } {
  const github: Fake & { next: number } = {
    next: 100,
    dispatch: vi.fn<GithubDeps['dispatch']>(async () => {
      github.next += 1;
      runs.set(github.next, { id: github.next, state: 'running' });
      return github.next;
    }),
    cancel: vi.fn<GithubDeps['cancel']>(async () => {}),
    run: vi.fn<GithubDeps['run']>(async (id) => runs.get(id) ?? null),
    jobs: vi.fn<GithubDeps['jobs']>(async () => jobs),
    reviewZip: vi.fn<GithubDeps['reviewZip']>(async () => null),
  };
  return github;
}

let api: TestApi;
afterEach(() => {
  vi.mocked(reportError).mockClear();
  return api.close();
});

/** The API with the collection imported, the wishlist's SETI, and `github` as GitHub (none for a preview). */
async function withCollection(github: GithubDeps | null = fakeGithub(), now = () => 5000) {
  api = testApi((base) => ({ fillIn: { ...base.fillIn, github, now } }));
  const db = await api.db();
  await importCollection(db, COLLECTION);
  await seedRows(db, { gameRows: [curated()] });
  return github;
}

const asOwner = (query: string, variables: Record<string, unknown>) =>
  api.run(query, variables, { cookie: OWNER_COOKIE });
const codeOf = (res: Awaited<ReturnType<TestApi['run']>>) => res.errors[0]?.extensions?.code;
const rows = async () => (await api.db()).select().from(fillInRuns);
const deps = (db: Awaited<ReturnType<TestApi['db']>>, github: GithubDeps | null, now = 5000): FillInDeps => ({
  db: async () => db,
  github,
  now: () => now,
});

describe('startFillIn', () => {
  it('dispatches the game, stores its run, and answers it running', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const res = await asOwner(START, { id: 'azul' });
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({
      startFillIn: { available: true, state: 'RUNNING', url: RUN_URL(101), jobs: [] },
    });
    expect(github.dispatch.mock.calls).toEqual([['azul', {}]]);
    expect(await rows()).toEqual([{ gameId: 'azul', runId: 101, startedAt: 5000 }]);
  });

  it('dispatches only the tools job when asked for it, as Suggest more does', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const res = await asOwner(`mutation($id: String!) { startFillIn(id: $id, toolsOnly: true) { state } }`, {
      id: 'azul',
    });
    expect(res.errors).toEqual([]);
    expect(github.dispatch.mock.calls).toEqual([['azul', { toolsOnly: true }]]);
  });

  it('answers the run already going, and starts no other, on a second tap', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    await asOwner(START, { id: 'azul' });
    const again = await asOwner(START, { id: 'azul' });
    expect(again.data).toEqual({ startFillIn: { available: true, state: 'RUNNING', url: RUN_URL(101), jobs: [] } });
    expect(github.dispatch).toHaveBeenCalledTimes(1);
    expect(await rows()).toHaveLength(1);
  });

  it('starts a new run once the last one has ended, replacing the game’s row', async () => {
    const runs = new Map<number, RunInfo | null>();
    const github = (await withCollection(fakeGithub(runs))) as ReturnType<typeof fakeGithub>;
    await asOwner(START, { id: 'azul' });
    runs.set(101, { id: 101, state: 'failed' });
    const res = await asOwner(START, { id: 'azul' });
    expect(res.data).toMatchObject({ startFillIn: { state: 'RUNNING', url: RUN_URL(102) } });
    expect(github.dispatch).toHaveBeenCalledTimes(2);
    expect(await rows()).toEqual([{ gameId: 'azul', runId: 102, startedAt: 5000 }]);
  });

  it('starts a new run when GitHub no longer has the last one', async () => {
    const runs = new Map<number, RunInfo | null>();
    await withCollection(fakeGithub(runs));
    await asOwner(START, { id: 'azul' });
    runs.set(101, null);
    expect((await asOwner(START, { id: 'azul' })).data).toMatchObject({ startFillIn: { url: RUN_URL(102) } });
  });

  it('starts one run for two taps at once, the second answering the first’s start in flight', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const dispatched = github.dispatch.getMockImplementation()!;
    let entered!: () => void;
    const inFlight = new Promise<void>((resolve) => (entered = resolve));
    github.dispatch.mockImplementation(async (game) => {
      entered();
      await gate;
      return dispatched(game);
    });
    const first = asOwner(START, { id: 'azul' });
    await inFlight;
    const second = await asOwner(START, { id: 'azul' });
    expect(second.data).toEqual({ startFillIn: { available: true, state: 'RUNNING', url: null, jobs: [] } });
    release();
    expect((await first).data).toMatchObject({ startFillIn: { state: 'RUNNING', url: RUN_URL(101) } });
    expect(github.dispatch).toHaveBeenCalledTimes(1);
  });

  it('answers the winner’s run when another tap claims the game between this one’s read and its claim', async () => {
    const runs = new Map<number, RunInfo | null>();
    const github = fakeGithub(runs);
    await withCollection(github);
    const db = await api.db();
    // An ended run's row, which both taps would replace.
    await db.insert(fillInRuns).values({ gameId: 'azul', runId: 50, startedAt: 1 });
    runs.set(50, { id: 50, state: 'succeeded' });
    const racing = meanwhile(db, 'update', async () => {
      await startFillIn(deps(db, github, 6000), 'azul');
    });
    const answer = await startFillIn(deps(racing, github), 'azul');
    expect(answer).toEqual({ available: true, state: 'running', jobs: [], url: RUN_URL(101) });
    expect(github.dispatch).toHaveBeenCalledTimes(1);
    expect(await rows()).toEqual([{ gameId: 'azul', runId: 101, startedAt: 6000 }]);
  });

  it('does the same when the other tap inserts the game’s first row', async () => {
    const github = fakeGithub();
    await withCollection(github);
    const db = await api.db();
    const racing = meanwhile(db, 'insert', async () => {
      await startFillIn(deps(db, github, 6000), 'azul');
    });
    const answer = await startFillIn(deps(racing, github), 'azul');
    expect(answer.state).toBe('running');
    expect(github.dispatch).toHaveBeenCalledTimes(1);
  });

  it('takes a start that never finished for dead once it is older than CLAIM_MS', async () => {
    let clock = 5000;
    const github = (await withCollection(fakeGithub(), () => clock)) as ReturnType<typeof fakeGithub>;
    await (await api.db()).insert(fillInRuns).values({ gameId: 'azul', runId: null, startedAt: 5000 });
    clock = 5000 + CLAIM_MS - 1;
    expect((await asOwner(START, { id: 'azul' })).data).toMatchObject({ startFillIn: { url: null } });
    expect(github.dispatch).not.toHaveBeenCalled();
    clock = 5000 + CLAIM_MS;
    expect((await asOwner(START, { id: 'azul' })).data).toMatchObject({ startFillIn: { url: RUN_URL(101) } });
    expect(await rows()).toEqual([{ gameId: 'azul', runId: 101, startedAt: 5000 + CLAIM_MS }]);
  });

  it('leaves the game untouched, and says why in words, when GitHub refuses the dispatch', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    github.dispatch.mockRejectedValue(new GithubError('GitHub answered 403', 403));
    const res = await asOwner(START, { id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([502, 'DISPATCH_FAILED']);
    expect(res.errors[0].message).toBe(
      "Couldn't start the run for Azul. GitHub refused the site's token: it may have expired, or lack access to Actions.",
    );
    expect(await rows()).toEqual([]);
  });

  it.each([
    ['answers 204 with no run id', () => Promise.resolve(new Response(null, { status: 204 }))],
    ['is cut off after the request went out', () => Promise.reject(new DOMException('aborted', 'AbortError'))],
  ])('keeps the claim, and says to check GitHub, when the dispatch %s', async (_, answer) => {
    const fetchFn = vi.fn<typeof fetch>(async () => answer());
    await withCollection(githubClient('token', fetchFn));
    const res = await asOwner(START, { id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([502, 'DISPATCH_UNCERTAIN']);
    expect(res.errors[0].message).toBe(
      "The run for Azul may have started: check GitHub's Actions tab before starting another.",
    );
    // The claim stays, no run id yet: a tap meanwhile answers it going, and dispatches nothing more.
    expect(await rows()).toEqual([{ gameId: 'azul', runId: null, startedAt: 5000 }]);
    expect((await asOwner(START, { id: 'azul' })).data).toMatchObject({ startFillIn: { state: 'RUNNING', url: null } });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('puts an earlier run’s row back when a new dispatch fails', async () => {
    const runs = new Map<number, RunInfo | null>();
    const github = (await withCollection(fakeGithub(runs))) as ReturnType<typeof fakeGithub>;
    await asOwner(START, { id: 'azul' });
    runs.set(101, { id: 101, state: 'failed' });
    github.dispatch.mockRejectedValue(new GithubError('no answer', null));
    const res = await asOwner(START, { id: 'azul' });
    expect(res.errors[0].message).toBe("Couldn't start the run for Azul. GitHub didn't answer properly.");
    expect(await rows()).toEqual([{ gameId: 'azul', runId: 101, startedAt: 5000 }]);
  });

  it('cancels the run, and answers a conflict, when the game is removed as it starts', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const dispatched = github.dispatch.getMockImplementation()!;
    github.dispatch.mockImplementation(async (game) => {
      await removeGame({ db: api.db, runs: null }, 'azul');
      return dispatched(game);
    });
    const res = await asOwner(START, { id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([409, 'GAME_MOVED']);
    expect(github.cancel.mock.calls).toEqual([[101]]);
    expect(await rows()).toEqual([]);
  });

  it('dispatches the whole run when called without toolsOnly', async () => {
    const github = fakeGithub();
    await withCollection(github);
    await startFillIn(deps(await api.db(), github), 'azul');
    expect(github.dispatch.mock.calls).toEqual([['azul', {}]]);
  });

  it('answers a conflict, starting nothing, when the tap that won the claim has already ended its run', async () => {
    const runs = new Map<number, RunInfo | null>([[50, { id: 50, state: 'succeeded' }]]);
    const github = fakeGithub(runs);
    await withCollection(github);
    const db = await api.db();
    await db.insert(fillInRuns).values({ gameId: 'azul', runId: 50, startedAt: 1 });
    runs.set(60, { id: 60, state: 'failed' });
    const racing = meanwhile(db, 'update', async () => {
      await db.update(fillInRuns).set({ runId: 60, startedAt: 2 }).where(eq(fillInRuns.gameId, 'azul'));
    });
    const lost = await startFillIn(deps(racing, github), 'azul').catch((err: unknown) => err);
    expect(lost).toMatchObject({
      message: 'Azul was just started or moved: look again',
      extensions: { code: 'GAME_MOVED' },
      status: 409,
    });
    expect(github.dispatch).not.toHaveBeenCalled();
  });

  it('answers the same conflict when the row that beat this tap is gone again', async () => {
    const runs = new Map<number, RunInfo | null>([[50, { id: 50, state: 'succeeded' }]]);
    const github = fakeGithub(runs);
    await withCollection(github);
    const db = await api.db();
    await db.insert(fillInRuns).values({ gameId: 'azul', runId: 50, startedAt: 1 });
    const racing = meanwhile(db, 'update', async () => {
      await db.delete(fillInRuns).where(eq(fillInRuns.gameId, 'azul'));
    });
    await expect(startFillIn(deps(racing, github), 'azul')).rejects.toMatchObject({
      extensions: { code: 'GAME_MOVED' },
    });
    expect(github.dispatch).not.toHaveBeenCalled();
  });

  it('claims nothing for a game that was removed since it was read', async () => {
    const runs = new Map<number, RunInfo | null>([[50, { id: 50, state: 'succeeded' }]]);
    const github = fakeGithub(runs);
    await withCollection(github);
    const db = await api.db();
    await db.insert(fillInRuns).values({ gameId: 'azul', runId: 50, startedAt: 1 });
    const racing = meanwhile(db, 'update', async () => {
      await db.update(games).set({ status: 'removed' }).where(eq(games.id, 'azul'));
    });
    await expect(startFillIn(deps(racing, github), 'azul')).rejects.toMatchObject({
      extensions: { code: 'NOT_LISTED' },
    });
    expect(github.dispatch).not.toHaveBeenCalled();
    expect(await rows()).toEqual([{ gameId: 'azul', runId: 50, startedAt: 1 }]);
  });

  it('reports a failed cancel of a removed game’s run, naming it, and still answers the conflict', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const dispatched = github.dispatch.getMockImplementation()!;
    github.dispatch.mockImplementation(async (game) => {
      await removeGame({ db: api.db, runs: null }, 'azul');
      return dispatched(game);
    });
    github.cancel.mockRejectedValue(new Error('GitHub down'));
    const res = await asOwner(START, { id: 'azul' });
    expect(codeOf(res)).toBe('GAME_MOVED');
    expect(res.errors[0].message).toBe('Azul was moved or removed just now');
    expect(reportError).toHaveBeenCalledTimes(1);
    const [label, err] = vi.mocked(reportError).mock.calls[0] as [string, Error];
    expect(label).toBe('startFillIn: cancelling a run for a removed game failed');
    expect(err.message).toBe(`Azul (azul) was removed as its run ${RUN_URL(101)} started: cancel it in GitHub`);
    expect((err.cause as Error).message).toBe('GitHub down');
  });

  it('says in words that the workflow is missing when GitHub answers 404 to the dispatch', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    github.dispatch.mockRejectedValue(new GithubError('GitHub answered 404', 404));
    const res = await asOwner(START, { id: 'azul' });
    expect(res.errors[0].message).toBe(
      "Couldn't start the run for Azul. GitHub can't find the fill-in workflow on main.",
    );
  });

  it('starts a run for a wishlist game (#456), and refuses a removed one and one that is gone, dispatching nothing', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const wishlist = await asOwner(START, { id: 'seti' });
    expect(wishlist.data).toMatchObject({ startFillIn: { state: 'RUNNING' } });
    expect(github.dispatch).toHaveBeenCalledTimes(1);
    github.dispatch.mockClear();
    await (await api.db()).update(games).set({ status: 'removed' }).where(eq(games.id, 'seti'));
    const removed = await asOwner(START, { id: 'seti' });
    expect([removed.status, codeOf(removed)]).toEqual([409, 'NOT_LISTED']);
    expect(codeOf(await asOwner(START, { id: 'no-such-game' }))).toBe('NOT_FOUND');
    expect(codeOf(await asOwner(START, { id: 'Not A Slug' }))).toBe('BAD_REQUEST');
    expect(github.dispatch).not.toHaveBeenCalled();
  });

  it('is refused where there is no GitHub token (a preview), saying so in words, and never a 500', async () => {
    await withCollection(null);
    const res = await asOwner(START, { id: 'azul' });
    expect([res.status, codeOf(res), res.errors[0].message]).toEqual([
      503,
      'NOT_AVAILABLE',
      'Searching and checking run only on the live site',
    ]);
    expect(await rows()).toEqual([]);
  });
});

describe('fillInRun', () => {
  it('is none for a game with no run', async () => {
    await withCollection();
    expect((await asOwner(READ, { id: 'azul' })).data).toEqual({
      fillInRun: { available: true, state: 'NONE', url: null, jobs: [] },
    });
  });

  it('says a queued or running run is running, without reading its jobs', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    await asOwner(START, { id: 'azul' });
    expect((await asOwner(READ, { id: 'azul' })).data).toEqual({
      fillInRun: { available: true, state: 'RUNNING', url: RUN_URL(101), jobs: [] },
    });
    expect(github.jobs).not.toHaveBeenCalled();
  });

  it('gives an ended run’s state with each known job’s state and result line', async () => {
    const runs = new Map<number, RunInfo | null>();
    const jobs: JobInfo[] = [
      { name: 'suggest tool ideas', state: 'failed', summary: "No ideas: Claude's spend cap is reached." },
      { name: 'publish the rulebook', state: 'succeeded', summary: 'Published: 12 pages' },
      { name: 'some other job', state: 'failed', summary: 'ignored' },
    ];
    await withCollection(fakeGithub(runs, jobs));
    await asOwner(START, { id: 'azul' });
    runs.set(101, { id: 101, state: 'succeeded' });
    expect((await asOwner(READ, { id: 'azul' })).data).toEqual({
      fillInRun: {
        available: true,
        state: 'SUCCEEDED',
        url: RUN_URL(101),
        jobs: [
          { name: 'publish', state: 'SUCCEEDED', summary: 'Published: 12 pages' },
          { name: 'tools', state: 'FAILED', summary: "No ideas: Claude's spend cap is reached." },
        ],
      },
    });
    runs.set(101, { id: 101, state: 'failed' });
    expect((await asOwner(READ, { id: 'azul' })).data as { fillInRun: { state: string } }).toMatchObject({
      fillInRun: { state: 'FAILED' },
    });
  });

  it('is none for a run GitHub no longer has', async () => {
    const runs = new Map<number, RunInfo | null>();
    await withCollection(fakeGithub(runs));
    await asOwner(START, { id: 'azul' });
    runs.set(101, null);
    expect((await asOwner(READ, { id: 'azul' })).data).toMatchObject({ fillInRun: { state: 'NONE', url: null } });
  });

  it('says where there is no token that the run only runs on the live site, without reading anything', async () => {
    await withCollection(null);
    expect((await asOwner(READ, { id: 'azul' })).data).toEqual({
      fillInRun: { available: false, state: 'NONE', url: null, jobs: [] },
    });
  });

  it('answers a 502 in words when GitHub fails or answers garbage', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    await asOwner(START, { id: 'azul' });
    github.run.mockRejectedValue(new GithubError('GitHub answered 401', 401));
    const expired = await asOwner(READ, { id: 'azul' });
    expect([expired.status, codeOf(expired)]).toEqual([502, 'GITHUB_UNAVAILABLE']);
    expect(expired.errors[0].message).toBe(
      "Couldn't check the run. GitHub refused the site's token: it may have expired, or lack access to Actions.",
    );
    github.run.mockRejectedValue(new GithubError("GitHub's answer for run 101 was not what its API documents", 200));
    expect((await asOwner(READ, { id: 'azul' })).errors[0].message).toBe(
      "Couldn't check the run. GitHub didn't answer properly.",
    );
  });

  it('says in words that the workflow is missing when GitHub answers 404 to the read', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    await asOwner(START, { id: 'azul' });
    github.run.mockRejectedValue(new GithubError('GitHub answered 404', 404));
    expect((await asOwner(READ, { id: 'azul' })).errors[0].message).toBe(
      "Couldn't check the run. GitHub can't find the fill-in workflow on main.",
    );
  });

  it('reads a start in flight by the deployment’s clock, and by the real one where it has none', async () => {
    const github = fakeGithub();
    await withCollection(github);
    const db = await api.db();
    await db.insert(fillInRuns).values({ gameId: 'azul', runId: null, startedAt: 5000 });
    expect((await fillInRun(deps(db, github, 5000 + CLAIM_MS - 1), 'azul')).state).toBe('running');
    expect((await fillInRun(deps(db, github, 5000 + CLAIM_MS), 'azul')).state).toBe('none');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(5000 + CLAIM_MS - 1);
      expect((await fillInRun({ db: async () => db, github }, 'azul')).state).toBe('running');
    } finally {
      vi.useRealTimers();
    }
  });

  it('is refused for a removed game, and read for a wishlist one (#456)', async () => {
    await withCollection();
    expect((await asOwner(READ, { id: 'seti' })).data).toMatchObject({ fillInRun: { state: 'NONE' } });
    await (await api.db()).update(games).set({ status: 'removed' }).where(eq(games.id, 'seti'));
    expect(codeOf(await asOwner(READ, { id: 'seti' }))).toBe('NOT_LISTED');
  });

  it('keeps a row’s game: a run for another game is not read for this one', async () => {
    await withCollection();
    await asOwner(START, { id: 'azul' });
    expect((await asOwner(READ, { id: 'catan' })).data).toMatchObject({ fillInRun: { state: 'NONE' } });
    expect(await (await api.db()).select().from(fillInRuns).where(eq(fillInRuns.gameId, 'azul'))).toHaveLength(1);
  });
});

describe('both operations', () => {
  it.each([
    ['startFillIn', START],
    ['fillInRun', READ],
  ])('%s is the owner’s alone, and only as JSON', async (_, query) => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const anyone = await api.run(query, { id: 'azul' });
    expect([anyone.status, codeOf(anyone)]).toEqual([403, 'FORBIDDEN']);
    const form = await api.run(query, { id: 'azul' }, { cookie: OWNER_COOKIE, contentType: 'text/plain' });
    expect(form.status).toBe(415);
    expect(github.dispatch).not.toHaveBeenCalled();
    expect(github.run).not.toHaveBeenCalled();
  });
});

// The rulebook a run found: what the owner reviews, and Approve and Turn down,
// over a fake GitHub that has the preview job's artifact for the game's run.

const REVIEW = `query($id: String!) { rulebookReview(id: $id) { waiting hash host publisher sourceWords pages size pictures url checks { label ok note } } }`;
const APPROVE = `mutation($id: String!, $hash: String!) { approveRulebook(id: $id, hash: $hash) { state url } }`;
const TURN_DOWN = `mutation($id: String!, $hash: String!) { turnDownRulebook(id: $id, hash: $hash) { state url } }`;
const ok = { ok: true, note: 'Matches the box.' };
const reviewJson = (over: object = {}) =>
  JSON.stringify({
    game: 'azul',
    pick: {
      url: 'https://www.example.com/azul.pdf',
      host: 'www.example.com',
      publisher: 'Plan B Games',
      source: 'publisher-list',
      game: ok,
      edition: ok,
      english: ok,
      complete: { ok: false, note: 'Looks like a summary.' },
      pages: 12,
    },
    sourceWords: "The publisher's own site",
    size: 2048,
    hash: 'abcdef012345',
    pages: 12,
    ...over,
  });
/** The pick of a review file, with `over` changed. */
const reviewPick = (over: object = {}) => ({ ...(JSON.parse(reviewJson()) as { pick: object }).pick, ...over });
const WEBP = 'RIFF....WEBPVP8 ';
const WEBP2 = 'RIFF....WEBPVP8L';
const reviewZip = (json = reviewJson(), page = WEBP, page2 = WEBP2) =>
  zipOf({ 'review.json': json, 'page-1.webp': page, 'page-2.webp': page2 });

describe('the rulebook under review', () => {
  /** A GitHub whose run 101 left `zip`, the game having been started. */
  async function started(zip: Uint8Array | null) {
    const runs = new Map<number, RunInfo | null>();
    const github = (await withCollection(fakeGithub(runs))) as ReturnType<typeof fakeGithub>;
    github.reviewZip.mockImplementation(async () => zip);
    await asOwner(START, { id: 'azul' });
    runs.set(101, { id: 101, state: 'succeeded' });
    return github;
  }

  it('shows what the preview left: the source, what was checked, and its first pages as data addresses', async () => {
    await started(reviewZip());
    const res = await asOwner(REVIEW, { id: 'azul' });
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({
      rulebookReview: {
        waiting: true,
        hash: 'abcdef012345',
        host: 'www.example.com',
        publisher: 'Plan B Games',
        sourceWords: "The publisher's own site",
        pages: 12,
        size: 2048,
        url: 'https://www.example.com/azul.pdf',
        pictures: [WEBP, WEBP2].map((p) => `data:image/webp;base64,${Buffer.from(p).toString('base64')}`),
        checks: [
          { label: 'Source', ok: true, note: 'Publisher' },
          { label: 'Right game', ...ok },
          { label: 'Right edition', ...ok },
          { label: 'English', ...ok },
          { label: 'Full rules', ok: false, note: 'Looks like a summary.' },
        ],
      },
    });
  });

  it('shows only plain text, whatever the file says', async () => {
    const pick = reviewPick({ publisher: 'Plan B <b>Games</b> https://evil.test' });
    await started(reviewZip(reviewJson({ pick, sourceWords: '[x](http://e.test) @bob' })));
    const res = await asOwner(REVIEW, { id: 'azul' });
    expect(res.data).toMatchObject({ rulebookReview: { publisher: 'Plan B Games', sourceWords: 'x' } });
  });

  it("says where a copy from another site came from, with its host, where the publisher's own needs no more", async () => {
    const pick = reviewPick({ source: 'elsewhere' });
    await started(reviewZip(reviewJson({ pick, sourceWords: "Not the publisher's: a copy from another site" })));
    const res = await asOwner(REVIEW, { id: 'azul' });
    const { checks } = (res.data as { rulebookReview: { checks: { label: string; ok: boolean; note: string }[] } })
      .rulebookReview;
    expect(checks[0]).toEqual({
      label: 'Source',
      ok: false,
      note: "Not the publisher's: a copy from another site, www.example.com",
    });
  });

  it('says so, in one check, when Claude could not open the PDF', async () => {
    const pick = reviewPick({ unreadable: true });
    await started(reviewZip(reviewJson({ pick })));
    const res = await asOwner(REVIEW, { id: 'azul' });
    expect(res.data).toMatchObject({
      rulebookReview: {
        checks: [
          { label: 'Source', ok: true },
          { label: 'Right game', ...ok },
          { label: 'Opened by Claude', ok: false },
        ],
      },
    });
  });

  it.each([
    ['no artifact', null],
    ['a zip that is not one', new TextEncoder().encode('nope')],
    ['a review for another game', reviewZip(reviewJson({ game: 'catan' }))],
    ['a review that is not the shape', reviewZip('{"game":"azul"}')],
    ['a link that is not https', reviewZip(reviewJson({ pick: reviewPick({ url: 'javascript:alert(1)' }) }))],
    ['a host that is not the link’s', reviewZip(reviewJson({ pick: reviewPick({ host: 'evil.example' }) }))],
    ['a picture that is not a WebP', reviewZip(reviewJson(), 'PNG not webp   ')],
    ['a later picture that is not a WebP', reviewZip(reviewJson(), WEBP, 'PNG not webp   ')],
    ['no pictures', zipOf({ 'review.json': reviewJson() })],
    ['a review that is not JSON', reviewZip('{')],
  ])('waits for nothing on %s', async (_what, zip) => {
    await started(zip);
    const res = await asOwner(REVIEW, { id: 'azul' });
    expect(res.data).toMatchObject({ rulebookReview: { waiting: false, pictures: [], checks: [] } });
  });

  it('takes a picture of 13 bytes that starts RIFF and has WEBP at 8, and none of 12, or with either word wrong', async () => {
    for (const [page, waiting] of [
      ['RIFF....WEBP', false],
      ['RIFF....WEBPx', true],
      ['XIFF....WEBPVP8 ', false],
      ['RIFF....WEBQVP8 ', false],
    ] as const) {
      await started(reviewZip(reviewJson(), page));
      const res = await asOwner(REVIEW, { id: 'azul' });
      expect(res.data, page).toMatchObject({ rulebookReview: { waiting } });
      await api.close();
    }
  });

  it('reads at most 20 pictures, however many the artifact holds', async () => {
    const pages = Object.fromEntries(Array.from({ length: 21 }, (_, n) => [`page-${n + 1}.webp`, WEBP]));
    await started(zipOf({ 'review.json': reviewJson(), ...pages }));
    const res = await asOwner(REVIEW, { id: 'azul' });
    expect(res.errors).toEqual([]);
    const { pictures } = (res.data as { rulebookReview: { pictures: string[] } }).rulebookReview;
    expect(pictures.length).toBe(20);
  });

  it('reads nothing for a run that has not got its id yet, and nothing from GitHub where there is no token', async () => {
    const github = await started(reviewZip());
    const db = await api.db();
    await db.update(fillInRuns).set({ runId: null }).where(eq(fillInRuns.gameId, 'azul'));
    expect((await asOwner(REVIEW, { id: 'azul' })).data).toMatchObject({ rulebookReview: { waiting: false } });
    expect(github.reviewZip).not.toHaveBeenCalled();
    await db.update(fillInRuns).set({ runId: 101 }).where(eq(fillInRuns.gameId, 'azul'));
    const none = deps(db, null);
    expect(await rulebookReview(none, 'azul')).toMatchObject({ waiting: false, pictures: [] });
    await expect(approveRulebook(none, 'azul', 'abcdef012345')).rejects.toMatchObject({
      extensions: expect.objectContaining({ code: 'REVIEW_GONE' }) as unknown,
    });
  });

  it('answers a 502 in words when GitHub cannot give the review, with the status when it has one', async () => {
    const github = await started(reviewZip());
    github.reviewZip.mockRejectedValue(new GithubError('GitHub answered 404', 404));
    const gone = await asOwner(REVIEW, { id: 'azul' });
    expect([gone.status, codeOf(gone), gone.errors[0].message]).toEqual([
      502,
      'GITHUB_UNAVAILABLE',
      "Couldn't read the rulebook's review (GitHub answered 404).",
    ]);
    github.reviewZip.mockRejectedValue(new Error('socket hang up'));
    expect((await asOwner(REVIEW, { id: 'azul' })).errors[0].message).toBe("Couldn't read the rulebook's review.");
    github.reviewZip.mockRejectedValue(new GithubError('no status', null));
    expect((await asOwner(REVIEW, { id: 'azul' })).errors[0].message).toBe("Couldn't read the rulebook's review.");
  });

  it('waits for nothing before any run, and only the owner may ask', async () => {
    await withCollection();
    expect((await asOwner(REVIEW, { id: 'azul' })).data).toMatchObject({ rulebookReview: { waiting: false } });
    expect(codeOf(await api.run(REVIEW, { id: 'azul' }))).toBe('FORBIDDEN');
  });

  it('Approve starts the publish part, naming the run under review, and the run is now the new one', async () => {
    const github = await started(reviewZip());
    const res = await asOwner(APPROVE, { id: 'azul', hash: 'abcdef012345' });
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({ approveRulebook: { state: 'RUNNING', url: RUN_URL(102) } });
    expect(github.dispatch.mock.calls.at(-1)).toEqual(['azul', { part: 'publish', reviewRun: 101 }]);
    expect(await rows()).toEqual([{ gameId: 'azul', runId: 102, startedAt: 5000 }]);
  });

  it('Turn down starts nothing: it only closes the review, forgetting the run (#456)', async () => {
    const github = await started(reviewZip());
    const res = await asOwner(TURN_DOWN, { id: 'azul', hash: 'abcdef012345' });
    expect(res.data).toMatchObject({ turnDownRulebook: { state: 'NONE' } });
    expect(github.dispatch).toHaveBeenCalledTimes(1);
    expect(await rows()).toEqual([]);
  });

  it('refuses Approve and Turn down naming a PDF other than the one under review, starting nothing', async () => {
    const github = await started(reviewZip());
    for (const mutation of [APPROVE, TURN_DOWN])
      expect(codeOf(await asOwner(mutation, { id: 'azul', hash: '000000000000' }))).toBe('REVIEW_GONE');
    expect(github.dispatch).toHaveBeenCalledTimes(1);
  });

  it('refuses Approve and Turn down when the review is not there, starting nothing', async () => {
    const github = await started(null);
    for (const mutation of [APPROVE, TURN_DOWN])
      expect(codeOf(await asOwner(mutation, { id: 'azul', hash: 'abcdef012345' }))).toBe('REVIEW_GONE');
    expect(github.dispatch).toHaveBeenCalledTimes(1);
  });

  it('is refused to anyone but the owner, and where GitHub is out of reach says there is nothing', async () => {
    const github = await started(reviewZip());
    expect(codeOf(await api.run(APPROVE, { id: 'azul', hash: 'abcdef012345' }))).toBe('FORBIDDEN');
    expect(github.dispatch).toHaveBeenCalledTimes(1);
    await withCollection(null);
    expect((await asOwner(REVIEW, { id: 'azul' })).data).toMatchObject({ rulebookReview: { waiting: false } });
  });
});

describe('forget, which closes a game’s review', () => {
  const ROW = { gameId: 'azul', runId: 101, startedAt: 5000 };

  it('is refused where there is no GitHub, with its own code', async () => {
    await withCollection(null);
    const err = await forget(deps(await api.db(), null), 'azul').catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 503, extensions: { code: 'NOT_AVAILABLE' } });
  });

  it('answers none, reading nothing, for a game with no run', async () => {
    const github = (await withCollection()) as Fake;
    expect(await forget(deps(await api.db(), github), 'azul')).toMatchObject({ state: 'none' });
    expect(github.run).not.toHaveBeenCalled();
  });

  it('refuses while the run is still going, keeping its row, by the deployment’s clock', async () => {
    const runs = new Map<number, RunInfo | null>([[101, { id: 101, state: 'running' }]]);
    const github = (await withCollection(fakeGithub(runs))) as Fake;
    const db = await api.db();
    await db.insert(fillInRuns).values(ROW);
    const err = await forget(deps(db, github), 'azul').catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 409, extensions: { code: 'GAME_MOVED' } });
    // A start still in flight counts as going by the clock given, not the real one.
    await db.update(fillInRuns).set({ runId: null }).where(eq(fillInRuns.gameId, 'azul'));
    const inFlight = await forget(deps(db, github, 5001), 'azul').catch((e: unknown) => e);
    expect(inFlight).toMatchObject({ status: 409, extensions: { code: 'GAME_MOVED' } });
    expect(await rows()).toHaveLength(1);
  });

  it('forgets an ended run, and only that row', async () => {
    const runs = new Map<number, RunInfo | null>([[101, { id: 101, state: 'succeeded' }]]);
    const github = (await withCollection(fakeGithub(runs))) as Fake;
    const db = await api.db();
    await db.insert(fillInRuns).values([ROW, { gameId: 'seti', runId: 102, startedAt: 5000 }]);
    expect(await forget(deps(db, github), 'azul')).toMatchObject({ state: 'none' });
    expect((await rows()).map((r) => r.gameId)).toEqual(['seti']);
  });
});
