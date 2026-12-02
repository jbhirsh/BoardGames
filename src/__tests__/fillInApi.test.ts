// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { fillInRuns } from '../../api/_db/schema';
import { GithubError, githubClient, type GithubDeps, type JobInfo, type RunInfo } from '../../api/_lib/github';
import { CLAIM_MS, startFillIn, type FillInDeps } from '../../api/_resolvers/fillIn';
import { removeGame } from '../../api/_resolvers/removal';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { meanwhile } from './helpers/meanwhile';
import { curated, seed as seedRows } from './helpers/rows';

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
  };
  return github;
}

let api: TestApi;
afterEach(() => api.close());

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
    expect(github.dispatch.mock.calls).toEqual([['azul', false]]);
    expect(await rows()).toEqual([{ gameId: 'azul', runId: 101, startedAt: 5000 }]);
  });

  it('dispatches only the tools job when asked for it, as Suggest more does', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const res = await asOwner(`mutation($id: String!) { startFillIn(id: $id, toolsOnly: true) { state } }`, {
      id: 'azul',
    });
    expect(res.errors).toEqual([]);
    expect(github.dispatch.mock.calls).toEqual([['azul', true]]);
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

  it('is refused for a game not in the collection, and one that is gone, dispatching nothing', async () => {
    const github = (await withCollection()) as ReturnType<typeof fakeGithub>;
    const wishlist = await asOwner(START, { id: 'seti' });
    expect([wishlist.status, codeOf(wishlist)]).toEqual([409, 'NOT_IN_COLLECTION']);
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
      { name: 'draft the write-up', state: 'succeeded', summary: 'Drafted: 3 sections, 2 to check' },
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
          { name: 'write-up', state: 'SUCCEEDED', summary: 'Drafted: 3 sections, 2 to check' },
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

  it('is refused for a game not in the collection', async () => {
    await withCollection();
    expect(codeOf(await asOwner(READ, { id: 'seti' }))).toBe('NOT_IN_COLLECTION');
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
