// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  GithubError,
  githubClient,
  oneLine,
  parseDispatch,
  parseJobs,
  parseRun,
  runUrl,
  stateOf,
  RESULT_PREFIX,
  SUMMARY_MAX,
} from '../../api/_lib/github';

// What the site asks of GitHub and how it reads the answers (api/_lib/github.ts),
// against a fake fetch: the shapes GitHub documents, and answers that aren't them.

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fake = (answer: () => Response | Promise<Response>) => vi.fn<typeof fetch>(async () => answer());
const client = (fetchFn: typeof fetch) => githubClient('token-123', fetchFn);

describe('dispatch', () => {
  it('starts fill-in.yml on main for the game, asking for the run back, and answers its id', async () => {
    const fetchFn = fake(() => json({ workflow_run_id: 4242, run_url: 'x', html_url: 'y' }));
    expect(await client(fetchFn).dispatch('lost-cities')).toBe(4242);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.github.com/repos/jbhirsh/BoardGames/actions/workflows/fill-in.yml/dispatches');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      ref: 'main',
      inputs: { game: 'lost-cities', part: 'find', review_run: '' },
      return_run_details: true,
    });
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer token-123', 'X-GitHub-Api-Version': '2022-11-28' });
  });

  it('asks for the part and the review run it settles, and refuses a review run that is not an id', async () => {
    const fetchFn = fake(() => json({ workflow_run_id: 7 }));
    await client(fetchFn).dispatch('azul', { part: 'publish', reviewRun: 55 });
    expect((JSON.parse(fetchFn.mock.calls[0][1]?.body as string) as { inputs: unknown }).inputs).toEqual({
      game: 'azul',
      part: 'publish',
      review_run: '55',
    });
    await expect(client(fetchFn).dispatch('azul', { part: 'publish', reviewRun: -1 })).rejects.toBeInstanceOf(
      GithubError,
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('asks for the tools job alone, as Suggest more does, with the game', async () => {
    const fetchFn = fake(() => json({ workflow_run_id: 7 }));
    expect(await client(fetchFn).dispatch('lost-cities', { toolsOnly: true })).toBe(7);
    const sent: { inputs: unknown } = JSON.parse(fetchFn.mock.calls[0][1]?.body as string);
    expect(sent.inputs).toEqual({
      game: 'lost-cities',
      tools_only: 'true',
    });
  });

  it.each([
    ['a 204 with no run', () => new Response(null, { status: 204 })],
    ['an answer without the run id', () => json({ run_url: 'x' })],
    ['a run id that is not a number', () => json({ workflow_run_id: 'abc' })],
    ['an answer that is not JSON', () => new Response('<html>', { status: 200 })],
  ])('fails on %s, which may have started the run, without a retry', async (_, answer) => {
    const fetchFn = fake(answer);
    await expect(client(fetchFn).dispatch('azul')).rejects.toMatchObject({ maybeStarted: true });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('carries GitHub’s status when it refuses', async () => {
    const err = await client(fake(() => json({ message: 'Resource not accessible' }, 403)))
      .dispatch('azul')
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ name: 'GithubError', status: 403, maybeStarted: false });
  });

  it('fails, with no status, when GitHub cannot be reached', async () => {
    const err = await client(
      fake(() => {
        throw new TypeError('fetch failed');
      }),
    )
      .dispatch('azul')
      .catch((e: unknown) => e);
    // The request may have been accepted all the same: not a refusal.
    expect(err).toMatchObject({ name: 'GithubError', status: null, maybeStarted: true });
  });
});

describe('cancel', () => {
  it('posts to the run’s cancel', async () => {
    const fetchFn = fake(() => new Response(null, { status: 202 }));
    await client(fetchFn).cancel(77);
    expect(fetchFn.mock.calls[0][0]).toBe('https://api.github.com/repos/jbhirsh/BoardGames/actions/runs/77/cancel');
  });

  it.each([404, 409])('takes a %s (gone or over already) as done', async (status) => {
    await expect(client(fake(() => json({}, status))).cancel(77)).resolves.toBeUndefined();
  });

  it('fails on any other refusal, and on an id that is not a run', async () => {
    await expect(client(fake(() => json({}, 500))).cancel(77)).rejects.toMatchObject({ status: 500 });
    const fetchFn = fake(() => json({}));
    await expect(client(fetchFn).cancel(-1)).rejects.toBeInstanceOf(GithubError);
    await expect(client(fetchFn).cancel(1.5)).rejects.toBeInstanceOf(GithubError);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('run', () => {
  it.each([
    ['queued', null, 'running'],
    ['in_progress', null, 'running'],
    ['waiting', null, 'running'],
    ['completed', 'success', 'succeeded'],
    ['completed', 'failure', 'failed'],
    ['completed', 'cancelled', 'failed'],
    ['completed', 'timed_out', 'failed'],
  ])('reads %s / %s as %s', async (status, conclusion, state) => {
    const run = await client(fake(() => json({ id: 9, status, conclusion }))).run(9);
    expect(run).toEqual({ id: 9, state });
  });

  it('is null for a run GitHub no longer has', async () => {
    expect(await client(fake(() => json({ message: 'Not Found' }, 404))).run(9)).toBeNull();
  });

  it.each([
    ['garbage', () => json('nope')],
    ['a status it does not know', () => json({ id: 9, status: 'dancing', conclusion: null })],
    ['a completed run with no conclusion', () => json({ id: 9, status: 'completed', conclusion: null })],
    ['not JSON', () => new Response('oops')],
  ])('fails on %s', async (_, answer) => {
    await expect(client(fake(answer)).run(9)).rejects.toBeInstanceOf(GithubError);
  });

  it('fails on a 401 (an expired token) with its status', async () => {
    await expect(client(fake(() => json({ message: 'Bad credentials' }, 401))).run(9)).rejects.toMatchObject({
      status: 401,
    });
  });
});

describe('jobs', () => {
  it('reads each job’s state and its result step’s line', async () => {
    const jobs = await client(
      fake(() =>
        json({
          total_count: 2,
          jobs: [
            {
              name: 'draft the write-up',
              status: 'completed',
              conclusion: 'success',
              steps: [{ name: 'Set up job' }, { name: `${RESULT_PREFIX}Drafted: 3 sections, 2 to check` }],
            },
            { name: 'skipped one', status: 'completed', conclusion: 'skipped', steps: [] },
            { name: 'running one', status: 'in_progress', conclusion: null },
          ],
        }),
      ),
    ).jobs(9);
    expect(jobs).toEqual([
      { name: 'draft the write-up', state: 'succeeded', summary: 'Drafted: 3 sections, 2 to check' },
      { name: 'running one', state: 'running', summary: null },
    ]);
  });

  it('has no line when the result step never started or came out blank', () => {
    const job = (steps: { name: string }[]) =>
      parseJobs({ jobs: [{ name: 'j', status: 'completed', conclusion: 'failure', steps }] });
    expect(job([{ name: 'Set up job' }])).toEqual([{ name: 'j', state: 'failed', summary: null }]);
    expect(job([{ name: RESULT_PREFIX }])).toEqual([{ name: 'j', state: 'failed', summary: null }]);
  });

  it('takes a result step whose name is an expression GitHub did not evaluate for no result', () => {
    const jobs = parseJobs({
      jobs: [
        {
          name: 'j',
          status: 'completed',
          conclusion: 'failure',
          steps: [{ name: `${RESULT_PREFIX}\${{ steps.draft.outputs.summary }}` }],
        },
      ],
    });
    expect(jobs).toEqual([{ name: 'j', state: 'failed', summary: null }]);
  });

  it('fails on an answer that is not a list of jobs', async () => {
    await expect(client(fake(() => json({ jobs: 'many' }))).jobs(9)).rejects.toBeInstanceOf(GithubError);
  });
});

describe('the parsers', () => {
  it('reads a state from status and conclusion', () => {
    expect(stateOf('completed', 'skipped')).toBe('skipped');
    expect(stateOf('completed', null)).toBeNull();
    expect(stateOf('unknown', 'success')).toBeNull();
  });

  it('cuts a result line to its first non-blank line, tidied, at most SUMMARY_MAX long', () => {
    expect(oneLine('\n  Drafted:   3 sections \nsecond line')).toBe('Drafted: 3 sections');
    expect(oneLine('x'.repeat(500))).toHaveLength(SUMMARY_MAX);
    expect(oneLine('  \n ')).toBeNull();
    expect(oneLine(null)).toBeNull();
  });

  it('reads a dispatch’s run id only when it is a positive whole number', () => {
    expect(parseDispatch({ workflow_run_id: 5 })).toBe(5);
    for (const bad of [{ workflow_run_id: 0 }, { workflow_run_id: 1.5 }, {}, null, 'x'])
      expect(parseDispatch(bad)).toBeNull();
    expect(parseRun({ id: 1, status: 'queued', conclusion: null })).toEqual({ id: 1, state: 'running' });
  });
});

describe('reviewZip', () => {
  const listing = (over: object = {}) => ({
    artifacts: [{ id: 9, name: 'rulebook-review', expired: false, size_in_bytes: 500, ...over }],
  });

  it('lists the run’s artifact by name, then downloads the live one', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(listing()))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3])));
    expect(await client(fetchFn).reviewZip(31)).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/jbhirsh/BoardGames/actions/runs/31/artifacts?name=rulebook-review&per_page=10',
    );
    expect(fetchFn.mock.calls[1][0]).toBe('https://api.github.com/repos/jbhirsh/BoardGames/actions/artifacts/9/zip');
  });

  it('answers none for no artifact, an expired one or a download that is gone', async () => {
    expect(await client(fake(() => json({ artifacts: [] }))).reviewZip(31)).toBeNull();
    expect(await client(fake(() => json(listing({ expired: true })))).reviewZip(31)).toBeNull();
    const gone = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(listing()))
      .mockResolvedValueOnce(new Response('', { status: 410 }));
    expect(await client(gone).reviewZip(31)).toBeNull();
  });

  it('refuses an artifact too large to be a review, and an answer that is not a listing', async () => {
    await expect(client(fake(() => json(listing({ size_in_bytes: 99_000_000 })))).reviewZip(31)).rejects.toBeInstanceOf(
      GithubError,
    );
    await expect(client(fake(() => json({ nope: 1 }))).reviewZip(31)).rejects.toBeInstanceOf(GithubError);
    await expect(client(fake(() => json({}))).reviewZip(0)).rejects.toBeInstanceOf(GithubError);
  });
});

describe('a run id that cannot be one', () => {
  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    'is refused before any request, whichever call it is given to: %s',
    async (id) => {
      const fetchFn = fake(() => json({}));
      const c = client(fetchFn);
      const message = `${id} is not a run's id`;
      for (const call of [
        () => c.cancel(id),
        () => c.run(id),
        () => c.jobs(id),
        () => c.reviewZip(id),
        () => c.dispatch('azul', { part: 'publish', reviewRun: id }),
      ]) {
        await expect(call()).rejects.toMatchObject({ name: 'GithubError', message, status: null, maybeStarted: false });
      }
      expect(fetchFn).not.toHaveBeenCalled();
    },
  );

  it('takes the smallest whole id, 1', async () => {
    const fetchFn = fake(() => json({ id: 1, status: 'queued', conclusion: null }));
    expect(await client(fetchFn).run(1)).toEqual({ id: 1, state: 'running' });
  });
});

describe('what a failed read is, and is not', () => {
  it('is no possible start for a GET that could not reach GitHub', async () => {
    const err = await client(
      fake(() => {
        throw new TypeError('fetch failed');
      }),
    )
      .run(9)
      .catch((e: unknown) => e);
    expect(err).toMatchObject({
      status: null,
      maybeStarted: false,
      message: 'GitHub did not answer GET /repos/jbhirsh/BoardGames/actions/runs/9',
    });
    expect((err as GithubError).cause).toBeInstanceOf(TypeError);
  });

  it('is no possible start for a GET that answered what is not JSON, or not the shape', async () => {
    const notJson = await client(fake(() => new Response('oops')))
      .run(9)
      .catch((e: unknown) => e);
    expect(notJson).toMatchObject({ status: 200, maybeStarted: false });
    const badShape = await client(fake(() => json('nope')))
      .run(9)
      .catch((e: unknown) => e);
    expect(badShape).toMatchObject({
      status: 200,
      maybeStarted: false,
      message: "GitHub's answer for run 9 was not what its API documents",
    });
    const badJobs = await client(fake(() => json({ jobs: 'many' })))
      .jobs(9)
      .catch((e: unknown) => e);
    expect(badJobs).toMatchObject({ status: 200, maybeStarted: false });
  });

  it('may have started a run when a POST answered what is not JSON, or no run id', async () => {
    const notJson = await client(fake(() => new Response('<html>')))
      .dispatch('azul')
      .catch((e: unknown) => e);
    expect(notJson).toMatchObject({ status: 200, maybeStarted: true });
    const none = await client(fake(() => new Response(null, { status: 204 })))
      .dispatch('azul')
      .catch((e: unknown) => e);
    expect(none).toMatchObject({ status: 204, maybeStarted: true });
  });

  it('treats a 404 with an unreadable or empty body as an answer of its own', async () => {
    const unreadable = {
      ok: false,
      status: 404,
      text: () => Promise.reject(new Error('stream broke')),
    } as unknown as Response;
    expect(await client(fake(() => unreadable)).run(9)).toBeNull();
    await expect(client(fake(() => unreadable)).cancel(9)).resolves.toBeUndefined();
    expect(await client(fake(() => new Response('', { status: 404 }))).run(9)).toBeNull();
  });

  it('sends no body with a GET or a bodyless POST', async () => {
    const fetchFn = fake(() => json({ id: 9, status: 'queued', conclusion: null }));
    await client(fetchFn).run(9);
    expect(fetchFn.mock.calls[0][1]?.body).toBeUndefined();
    const cancelFn = fake(() => new Response(null, { status: 202 }));
    await client(cancelFn).cancel(9);
    expect(cancelFn.mock.calls[0][1]?.body).toBeUndefined();
  });
});

describe('what the parsers leave out', () => {
  it('reads no run for a skipped one, or one whose state is unknown', () => {
    expect(parseRun({ id: 1, status: 'completed', conclusion: 'skipped' })).toBeNull();
    expect(parseRun({ id: 1, status: 'dancing', conclusion: null })).toBeNull();
  });

  it('lists no job whose state is unknown, nor one that was skipped', () => {
    const job = (status: string, conclusion: string | null) => ({ name: 'j', status, conclusion, steps: [] });
    expect(parseJobs({ jobs: [job('dancing', null), job('completed', null), job('completed', 'skipped')] })).toEqual(
      [],
    );
  });

  it('takes the first line with text in it, even after a line of spaces', () => {
    expect(oneLine('   \nDrafted')).toBe('Drafted');
    expect(oneLine('\t\r\n\r\nok')).toBe('ok');
  });

  it('cuts at SUMMARY_MAX without leaving a trailing space', () => {
    expect(oneLine(`${'x'.repeat(SUMMARY_MAX - 1)} yyy`)).toBe('x'.repeat(SUMMARY_MAX - 1));
  });
});

describe('reviewZip, the download', () => {
  const listing = (artifacts: object[]) => ({ artifacts });
  const live = { id: 9, name: 'rulebook-review', expired: false, size_in_bytes: 500 };
  const MAX = 4 * 1024 * 1024;
  const download = (answer: Response | (() => never)) =>
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(listing([live])))
      .mockImplementationOnce(async () => (typeof answer === 'function' ? answer() : answer));

  it('picks the live artifact of that name from among others', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        json(listing([{ ...live, id: 1, name: 'something-else' }, { ...live, id: 2, expired: true }, live])),
      )
      .mockResolvedValueOnce(new Response(new Uint8Array([5])));
    expect(await client(fetchFn).reviewZip(31)).toEqual(new Uint8Array([5]));
    expect(fetchFn.mock.calls[1][0]).toBe('https://api.github.com/repos/jbhirsh/BoardGames/actions/artifacts/9/zip');
    expect(fetchFn.mock.calls[1][1]?.headers).toMatchObject({ Authorization: 'Bearer token-123' });
    const none = fake(() => json(listing([{ ...live, name: 'something-else' }])));
    expect(await client(none).reviewZip(31)).toBeNull();
  });

  it('fails as GitHub not answering, with its cause, when the download cannot be made', async () => {
    const cause = new TypeError('fetch failed');
    const err = await client(
      download(() => {
        throw cause;
      }),
    )
      .reviewZip(31)
      .catch((e: unknown) => e);
    expect(err).toMatchObject({
      name: 'GithubError',
      message: "GitHub did not answer the review's download",
      status: null,
      maybeStarted: false,
    });
    expect((err as GithubError).cause).toBe(cause);
  });

  it('is none for a download that is gone (404 or 410), and fails on any other refusal with its status', async () => {
    expect(await client(download(new Response('', { status: 404 }))).reviewZip(31)).toBeNull();
    expect(await client(download(new Response('', { status: 410 }))).reviewZip(31)).toBeNull();
    const err = await client(download(new Response('', { status: 500 })))
      .reviewZip(31)
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ message: "GitHub answered 500 to the review's download", status: 500 });
  });

  it('keeps a review of exactly the largest size, and refuses one over it, listed or downloaded', async () => {
    const exact = await client(download(new Response(new Uint8Array(MAX)))).reviewZip(31);
    expect(exact?.length).toBe(MAX);
    const over = await client(download(new Response(new Uint8Array(MAX + 1))))
      .reviewZip(31)
      .catch((e: unknown) => e);
    expect(over).toMatchObject({
      name: 'GithubError',
      status: 200,
      message: "GitHub's answer for run 31's review (too large) was not what its API documents",
    });
    const listedBig = fake(() => json(listing([{ ...live, size_in_bytes: MAX + 1 }])));
    await expect(client(listedBig).reviewZip(31)).rejects.toMatchObject({ status: 200, maybeStarted: false });
    const listedExact = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(listing([{ ...live, size_in_bytes: MAX }])))
      .mockResolvedValueOnce(new Response(new Uint8Array([1])));
    expect(await client(listedExact).reviewZip(31)).toEqual(new Uint8Array([1]));
  });
});

describe('runUrl', () => {
  it('is the run’s page on github.com', () => {
    expect(runUrl(4242)).toBe('https://github.com/jbhirsh/BoardGames/actions/runs/4242');
  });
});
