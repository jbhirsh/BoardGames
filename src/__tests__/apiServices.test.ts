// @vitest-environment node
import { abortReason } from './helpers/abortReason';
import { must } from '../../shared/must';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiDeps } from '../../api/_resolvers/context';

// api/_api.ts's outside-client wiring: spend meter, Claude, box art, store,
// GitHub token, owner report. Spies show what's passed and each call's
// phase.
const fake = vi.hoisted(() => ({
  meter: { allowed: vi.fn(() => Promise.resolve(true)), add: vi.fn(async () => {}) },
  getSpendMeter: vi.fn(),
  getLimiter: vi.fn(() => null),
  claudeLoads: vi.fn(),
  claudeFail: false,
  claudeOptions: [] as unknown[],
  instrument: vi.fn((client: unknown) => ({ instrumented: client })),
  requestDraft: vi.fn(() => Promise.resolve('a draft')),
  requestCards: vi.fn(() => Promise.resolve('some cards')),
  streamRulesAnswer: vi.fn(() => Promise.resolve('a stream')),
  reportError: vi.fn(async () => {}),
  locateArt: vi.fn(() => Promise.resolve(new URL('https://cf.geekdo-images.com/p.jpg'))),
  downloadArt: vi.fn(() => Promise.resolve(new Uint8Array([1]))),
  toBoxArt: vi.fn(() => Promise.resolve(new Uint8Array([2]))),
  storeFailure: vi.fn((err: unknown) => new Error('store failure', { cause: err })),
  put: vi.fn(() => Promise.resolve({})),
  putFail: undefined as Error | undefined,
  sharp: Symbol('sharp'),
  reader: vi.fn(() => Promise.resolve({ owner: true })),
  readerFail: undefined as Error | undefined,
  createApi: vi.fn(() => vi.fn()),
  phases: [] as string[],
}));

vi.mock('../../api/_lib/timing.js', async (importActual) => {
  const actual = await importActual<typeof import('../../api/_lib/timing.js')>();
  return {
    ...actual,
    phase: ((name: string, work: () => Promise<unknown>) => {
      fake.phases.push(name);
      return actual.phase(name, work);
    }) as typeof actual.phase,
  };
});

vi.mock('../../api/_lib/rateLimit.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/rateLimit.js')>()),
  getLimiter: fake.getLimiter,
  getSpendMeter: fake.getSpendMeter,
}));

vi.mock('../../api/_lib/rulesAssistant.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/rulesAssistant.js')>()),
  loadClaude: () => {
    fake.claudeLoads();
    if (fake.claudeFail) return Promise.reject(new Error('chunk failed to load'));
    return Promise.resolve({
      default: class {
        readonly options: unknown;
        constructor(options: unknown) {
          this.options = options;
          fake.claudeOptions.push(options);
        }
      },
    });
  },
  streamRulesAnswer: fake.streamRulesAnswer,
}));

vi.mock('../../api/_lib/sentry.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/sentry.js')>()),
  initSentry: vi.fn(),
  instrumentClaude: fake.instrument,
  reportError: fake.reportError,
}));

vi.mock('../../api/_lib/writeUp.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/writeUp.js')>()),
  requestDraft: fake.requestDraft,
}));

vi.mock('../../api/_lib/cardDraft.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/cardDraft.js')>()),
  requestCards: fake.requestCards,
}));

vi.mock('../../api/_lib/boxArt.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/boxArt.js')>()),
  locateArt: fake.locateArt,
  downloadArt: fake.downloadArt,
  toBoxArt: fake.toBoxArt,
  storeFailure: fake.storeFailure,
}));

vi.mock('sharp', () => ({ default: fake.sharp }));

vi.mock('@vercel/blob', () => ({
  put: async (...args: unknown[]) => {
    if (fake.putFail) throw fake.putFail;
    return fake.put(...(args as []));
  },
}));

vi.mock('../../api/_auth.js', () => ({
  auth: vi.fn(),
  toNodeHandler: vi.fn(),
  ownerSessionReader: vi.fn(() => async () => {
    if (fake.readerFail) throw fake.readerFail;
    return fake.reader();
  }),
}));

// Only createApi is looked at here: the real module would load the whole schema and its resolvers.
vi.mock('../../api/_resolvers/index.js', () => ({
  createApi: fake.createApi,
  notJson: () => new Response(null, { status: 415 }),
}));

import { ART_BUDGET_MS } from '../../api/_lib/boxArt.js';
import { ART_MAX_AGE } from '../../api/_lib/blobFiles.js';

/** The services as the function builds them, from a fresh load under the environment as stubbed. */
async function freshDeps(): Promise<ApiDeps> {
  vi.resetModules();
  await import('../../api/_api');
  const build = fake.createApi.mock.calls.at(-1) as unknown as [() => ApiDeps];
  return build[0]();
}

/** The names of the phases `run` times, in order. */
async function phases(run: () => Promise<unknown>): Promise<string[]> {
  fake.phases.length = 0;
  await run();
  return [...fake.phases];
}

// The first load of the API's modules is the import's cost, not a test's.
beforeAll(async () => {
  await import('../../api/_api');
});

beforeEach(() => {
  fake.claudeFail = false;
  fake.putFail = undefined;
  fake.readerFail = undefined;
  vi.stubEnv('VERCEL_BLOB_RETRIES', undefined);
  vi.stubEnv('ANTHROPIC_API_KEY', 'sk-test');
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
  vi.clearAllMocks();
  fake.claudeOptions.length = 0;
  fake.getSpendMeter.mockReturnValue(fake.meter);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the chat's spend meter", () => {
  it('is the month and day budget of the environment, failing closed within 2 s', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    await freshDeps();
    const { spendBudget } = await import('../../api/_lib/spend.js');
    expect(fake.getSpendMeter).toHaveBeenCalledWith('chat-spend', spendBudget('production'), { timeoutMs: 2000 });
  });

  it('times each read and each charge as a phase, handing the amount on', async () => {
    const deps = await freshDeps();
    const spend = deps.chat.spend!;
    expect(await phases(() => spend.allowed())).toEqual(['spend.check']);
    expect(fake.meter.allowed).toHaveBeenCalledTimes(1);
    expect(await phases(() => spend.add(1234))).toEqual(['spend.add']);
    expect(fake.meter.add).toHaveBeenCalledWith(1234);
  });
});

describe('Claude', () => {
  it("is built for the write-up's draft with the chat's key and no SDK retries, traced", async () => {
    const deps = await freshDeps();
    const draft = await deps.writeUp.draft('the source' as never, 5000);
    expect(fake.claudeOptions).toEqual([{ apiKey: 'sk-test', maxRetries: 0 }]);
    const { value: client } = must(fake.instrument.mock.results[0]) as { value: unknown };
    expect(fake.requestDraft).toHaveBeenCalledWith(client, 'the source', { timeoutMs: 5000 });
    expect(draft).toBe('a draft');
  });

  it('drafts cards on the same traced client, as a phase of its own', async () => {
    const deps = await freshDeps();
    const names = await phases(async () => {
      expect(await deps.writeUp.draftCards('the source' as never, ['setup', 'scoring'], 7000)).toBe('some cards');
    });
    expect(names).toEqual(['claude.load', 'claude.cards']);
    const { value: client } = must(fake.instrument.mock.results[0]) as { value: unknown };
    expect(fake.requestCards).toHaveBeenCalledWith(client, 'the source', ['setup', 'scoring'], { timeoutMs: 7000 });
  });

  it('has an empty key, not a missing one, when none is set', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);
    const deps = await freshDeps();
    await deps.writeUp.draft('s' as never, 1);
    expect(fake.claudeOptions).toEqual([{ apiKey: '', maxRetries: 0 }]);
  });

  it('streams the chat answer through the same traced client, as a phase', async () => {
    const deps = await freshDeps();
    const options = { question: 'q' } as never;
    const names = await phases(async () => {
      expect(await deps.chat.streamRulesAnswer(options)).toBe('a stream');
    });
    expect(names).toEqual(['claude.load', 'claude']);
    const { value: client } = must(fake.instrument.mock.results[0]) as { value: unknown };
    expect(fake.streamRulesAnswer).toHaveBeenCalledWith(client, options);
  });

  it('times the SDK load once, and tries again after a load that failed', async () => {
    const deps = await freshDeps();
    fake.claudeFail = true;
    await expect(deps.writeUp.draft('s' as never, 1)).rejects.toThrow('chunk failed to load');
    expect(fake.requestDraft).not.toHaveBeenCalled();
    fake.claudeFail = false;
    expect(await phases(() => deps.writeUp.draft('s' as never, 1))).toEqual(['claude.load', 'claude.write-up']);
    expect(fake.claudeLoads).toHaveBeenCalledTimes(2);
    expect(await phases(() => deps.writeUp.draft('s' as never, 1))).toEqual(['claude.write-up']);
    expect(fake.claudeLoads).toHaveBeenCalledTimes(2);
  });
});

describe("a moved game's box art", () => {
  it('has no deps with no store token, and leaves the retries setting alone', async () => {
    expect((await freshDeps()).suggestions.art).toBeNull();
    expect(process.env.VERCEL_BLOB_RETRIES).toBeUndefined();
  });

  it('hands the client its calls, each a phase, with the retries off', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store1_secret');
    vi.stubEnv('BGG_API_TOKEN', 'bgg-token');
    const art = (await freshDeps()).suggestions.art!;
    expect(process.env.VERCEL_BLOB_RETRIES).toBe('0');
    const deadline = AbortSignal.timeout(60_000);

    const own = art.deadline();
    expect(own).toBeInstanceOf(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    art.deadline();
    expect(timeout).toHaveBeenCalledWith(ART_BUDGET_MS);
    timeout.mockRestore();

    const url = new URL('https://cf.geekdo-images.com/p.jpg');
    expect(await phases(async () => expect(await art.locate({ item: 7 }, deadline)).toBeInstanceOf(URL))).toEqual([
      'bgg.image',
    ]);
    expect(fake.locateArt).toHaveBeenCalledWith({ item: 7 }, fetch, deadline, 'bgg-token');

    expect(await phases(async () => expect(await art.download(url, deadline)).toEqual(new Uint8Array([1])))).toEqual([
      'art.download',
    ]);
    expect(fake.downloadArt).toHaveBeenCalledWith(url, fetch, deadline);

    const bytes = new Uint8Array([9]);
    expect(await phases(async () => expect(await art.convert(bytes)).toEqual(new Uint8Array([2])))).toEqual([
      'sharp.load',
      'art.convert',
    ]);
    expect(fake.toBoxArt).toHaveBeenCalledWith(bytes, fake.sharp, undefined);
  });

  it('writes the picture to its path as a public, overwritable WebP, within the deadline, as a phase', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store1_secret');
    const art = (await freshDeps()).suggestions.art!;
    const deadline = new AbortController();
    const names = await phases(() => art.put('art/seti-0123456789ab.webp', new Uint8Array([5, 6]), deadline.signal));
    expect(names).toEqual(['blob.load', 'blob.put']);
    const [path, body, options] = fake.put.mock.calls[0] as unknown as [string, Buffer, Record<string, unknown>];
    expect(path).toBe('art/seti-0123456789ab.webp');
    expect(Buffer.isBuffer(body)).toBe(true);
    expect([...body]).toEqual([5, 6]);
    expect(options).toEqual({
      access: 'public',
      token: 'vercel_blob_rw_store1_secret',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'image/webp',
      cacheControlMaxAge: ART_MAX_AGE,
      abortSignal: expect.any(AbortSignal) as unknown,
    });
    // It ends with the art step's deadline, and by itself within 4 s.
    const signal = options.abortSignal as AbortSignal;
    expect(signal.aborted).toBe(false);
    deadline.abort(new Error('time is up'));
    expect(signal.aborted).toBe(true);
    expect(abortReason(signal).message).toBe('time is up');
  });

  it("answers a failed write as the store's failure, with the client's own errors", async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store1_secret');
    const art = (await freshDeps()).suggestions.art!;
    fake.putFail = new Error('store is down');
    await expect(art.put('art/x.webp', new Uint8Array(), new AbortController().signal)).rejects.toMatchObject({
      message: 'store failure',
      cause: fake.putFail,
    });
    expect(fake.storeFailure).toHaveBeenCalledWith(
      fake.putFail,
      expect.objectContaining({ put: expect.any(Function) as unknown }),
    );
  });

  it('leaves a write within its limit unaborted by the store limit alone', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store1_secret');
    const art = (await freshDeps()).suggestions.art!;
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await art.put('art/x.webp', new Uint8Array(), new AbortController().signal);
    expect(timeout).toHaveBeenCalledWith(4000);
    timeout.mockRestore();
  });
});

describe("the fill-in run's work", () => {
  it('is off without the store, a Find key and production, and built when it has all three', async () => {
    expect((await freshDeps()).fillIn.work).toBeNull();
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store1_secret');
    vi.stubEnv('ANTHROPIC_FIND_API_KEY', 'find-key');
    expect((await freshDeps()).fillIn.work).toBeNull();
    vi.stubEnv('VERCEL_ENV', 'production');
    const work = (await freshDeps()).fillIn.work!;
    expect(work).not.toBeNull();
    expect(Object.keys(work).sort()).toEqual(['dropPdf', 'find', 'publish', 'tools']);
    expect((await freshDeps()).fillIn.blobBase).toBe('https://store1.public.blob.vercel-storage.com');
  });
});

describe("the owner's session", () => {
  const withCookie = { cookie: 'better-auth.session_token=abc' };

  it('is read through sign-in, its reader loaded on the first request with a cookie', async () => {
    const deps = await freshDeps();
    expect(await deps.ownerSession({})).toEqual({ owner: false });
    expect(await deps.ownerSession(withCookie)).toEqual({ owner: true });
    expect(fake.reportError).not.toHaveBeenCalled();
  });

  it('reports a session that could not be read, and counts it signed out', async () => {
    const deps = await freshDeps();
    const failure = new Error('sign-in chunk failed');
    const authModule = await import('../../api/_auth.js');
    vi.spyOn(authModule, 'ownerSessionReader').mockImplementationOnce(() => {
      throw failure;
    });
    expect(await deps.ownerSession(withCookie)).toEqual({ owner: false });
    expect(fake.reportError).toHaveBeenCalledWith('auth: the session could not be read', failure);
  });
});
