// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';

vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  init: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(async () => true),
  setTag: vi.fn(),
  setAttribute: vi.fn(),
  instrumentGoogleGenAIClient: vi.fn(<T>(client: T) => client),
}));

// The profiler, counted as it's imported: each look mocks it afresh
// (vi.doMock), so an import since then counts once. Only Vercel's
// production and previews load it.
const profiler = vi.hoisted(() => ({ imported: 0 }));
function mockProfiler(): void {
  vi.doMock('@sentry/profiling-node', () => {
    profiler.imported++;
    return { nodeProfilingIntegration: () => ({ name: 'ProfilingIntegration' }) };
  });
}

import * as Sentry from '@sentry/node';
import {
  DATA_COLLECTION,
  flushSentry,
  initSentry,
  instrumentGemini,
  isPing,
  reportError,
  scrubLog,
  tagSynthetic,
} from '../../api/_lib/sentry';

// The API's Sentry setup (api/_lib/sentry.ts), its options as passed; what
// they make the SDK send is apiTracing.test.ts's.

describe('api Sentry helpers', () => {
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    consoleError.mockRestore();
  });

  it.each([
    ['production', ['Http', 'ConsoleLogs', 'ProfilingIntegration']],
    ['preview', ['Http', 'ConsoleLogs', 'ProfilingIntegration']],
    ['development', ['Http', 'ConsoleLogs']],
  ])(
    "initSentry traces every request under the deployment's environment (%s), but the health check",
    async (env, integrations) => {
      vi.stubEnv('SENTRY_DSN', 'https://key@sentry.example/1');
      vi.stubEnv('VERCEL_ENV', env);
      mockProfiler();
      await initSentry();
      const [options] = vi.mocked(Sentry.init).mock.calls[0];
      expect(options).toMatchObject({
        dsn: 'https://key@sentry.example/1',
        environment: env,
        tracesSampleRate: 1,
        dataCollection: DATA_COLLECTION,
        beforeSendLog: scrubLog,
      });
      // The event and span scrubs aren't exported: there, by kind alone.
      expect(typeof options?.beforeSend).toBe('function');
      expect(typeof options?.beforeSendSpan).toBe('function');
      expect((options?.integrations as Array<{ name: string }>).map((i) => i.name)).toEqual(integrations);
      expect(options?.transport).toBeUndefined();
    },
  );

  it.each(['production', 'preview'])('initSentry profiles while any sampled span is open, on %s', async (env) => {
    vi.stubEnv('VERCEL_ENV', env);
    mockProfiler();
    const imported = profiler.imported;
    await initSentry();
    expect(profiler.imported).toBe(imported + 1);
    const [options] = vi.mocked(Sentry.init).mock.calls[0];
    expect(options).toMatchObject({ environment: env, profileSessionSampleRate: 1, profileLifecycle: 'trace' });
  });

  it("initSentry still starts Sentry on a preview whose profiler can't load, and warns why", async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    const failure = new Error('Cannot find module ./sentry_cpu_profiler-linux-x64-glibc-137.node');
    vi.doMock('@sentry/profiling-node', () => {
      throw failure;
    });
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await initSentry();
      const [options] = vi.mocked(Sentry.init).mock.calls[0];
      expect(options).toMatchObject({ environment: 'preview', tracesSampleRate: 1 });
      expect(options?.profileSessionSampleRate).toBeUndefined();
      expect(options?.profileLifecycle).toBeUndefined();
      expect((options?.integrations as Array<{ name: string }>).map((i) => i.name)).toEqual(['Http', 'ConsoleLogs']);
      expect(consoleWarn).toHaveBeenCalledOnce();
      const [message, cause] = consoleWarn.mock.calls[0] as [string, Error];
      expect(message).toMatch(/profiling is off/);
      // Vitest wraps what a mock's factory throws; the import's own error is its cause.
      expect(cause.cause).toBe(failure);
      // Warned once Sentry is up, so it goes out as a log.
      expect(consoleWarn.mock.invocationCallOrder[0]).toBeGreaterThan(
        vi.mocked(Sentry.init).mock.invocationCallOrder[0],
      );
    } finally {
      consoleWarn.mockRestore();
    }
  });

  // Only a Vercel deployment loads it: a local run, a test or the build's scripts never do.
  it.each(['development', '', undefined])('initSentry neither profiles nor loads the profiler on %j', async (env) => {
    vi.stubEnv('VERCEL_ENV', env);
    mockProfiler();
    const imported = profiler.imported;
    await initSentry();
    const [options] = vi.mocked(Sentry.init).mock.calls[0];
    expect(options?.profileSessionSampleRate).toBeUndefined();
    expect(options?.profileLifecycle).toBeUndefined();
    expect((options?.integrations as Array<{ name: string }>).map((i) => i.name)).not.toContain('ProfilingIntegration');
    expect(profiler.imported).toBe(imported);
  });

  it('initSentry takes a transport of its own, for tests', async () => {
    const transport = vi.fn();
    await initSentry({ transport });
    expect(vi.mocked(Sentry.init).mock.calls[0][0]?.transport).toBe(transport);
  });

  it('collects no user, cookies, bodies, query strings, GraphQL variables, Gemini text, database values or local variables', () => {
    expect(DATA_COLLECTION).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { allow: ['accept', 'content-type', 'content-length', 'user-agent', 'x-synthetic'] },
        response: { allow: ['content-type', 'content-length', 'cache-control', 'server-timing'] },
      },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: true, variables: false },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      stackFrameVariables: false,
    });
  });

  it.each([
    ['/_vercel/ping', true],
    ['/_vercel/ping?x=1', true],
    ['/api/graphql', false],
    ['/_vercel/pingx', false],
    ['/api/_vercel/ping', false],
  ])('isPing(%s) is %s', (path, ping) => {
    expect(isPing(path)).toBe(ping);
  });

  it('scrubLog takes addresses and tokens out of the message and every text attribute', () => {
    expect(
      scrubLog({
        level: 'warn',
        message: 'no session for owner@example.com',
        attributes: { 'sentry.message.parameter.0': '/approve?token=abc', count: 2 },
      }),
    ).toEqual({
      level: 'warn',
      message: 'no session for [Filtered]',
      attributes: { 'sentry.message.parameter.0': '/approve?token=[Filtered]', count: 2 },
    });
    expect(scrubLog({ level: 'error', message: 'plain' })).toEqual({ level: 'error', message: 'plain' });
  });

  it("tagSynthetic marks a request by its x-synthetic header's own name, and ignores anything else", () => {
    tagSynthetic({ 'x-synthetic': 'probe' });
    expect(vi.mocked(Sentry.setTag)).toHaveBeenCalledExactlyOnceWith('synthetic', 'probe');
    expect(vi.mocked(Sentry.setAttribute)).toHaveBeenCalledExactlyOnceWith('synthetic', 'probe');
    vi.clearAllMocks();
    for (const value of [undefined, '', 'Probe', 'a@b.example', 'x'.repeat(33), ['probe', 'smoke']]) {
      tagSynthetic({ 'x-synthetic': value });
    }
    expect(vi.mocked(Sentry.setTag)).not.toHaveBeenCalled();
    expect(vi.mocked(Sentry.setAttribute)).not.toHaveBeenCalled();
  });

  it('flushSentry waits for what the request left unsent, for at most 2 s', async () => {
    await flushSentry();
    expect(vi.mocked(Sentry.flush)).toHaveBeenCalledExactlyOnceWith(2000);
  });

  it("instrumentGemini traces Gemini's client through Sentry's own wrapper", () => {
    const client = { models: {} };
    expect(instrumentGemini(client)).toBe(client);
    expect(vi.mocked(Sentry.instrumentGoogleGenAIClient)).toHaveBeenCalledExactlyOnceWith(client);
  });

  it('reportError captures, waits for the flush, then logs under the label', async () => {
    const boom = new Error('boom');
    const order: string[] = [];
    vi.mocked(Sentry.captureException).mockImplementation(() => {
      order.push('capture');
      return '';
    });
    vi.mocked(Sentry.flush).mockImplementation(async () => {
      order.push('flush');
      return true;
    });
    consoleError.mockImplementation(() => {
      order.push('log');
    });

    await reportError('votes api error:', boom);

    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(boom);
    expect(vi.mocked(Sentry.flush)).toHaveBeenCalledWith(2000);
    expect(consoleError).toHaveBeenCalledWith('votes api error:', boom);
    expect(order).toEqual(['capture', 'flush', 'log']);
  });
});
