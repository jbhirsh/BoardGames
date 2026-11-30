// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';

vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  init: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(async () => true),
  setTag: vi.fn(),
  setAttribute: vi.fn(),
  instrumentAnthropicAiClient: vi.fn(<T>(client: T) => client),
}));

import * as Sentry from '@sentry/node';
import {
  DATA_COLLECTION,
  flushSentry,
  initSentry,
  instrumentClaude,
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

  it.each(['production', 'preview', 'development'])(
    "initSentry traces every request under the deployment's environment (%s), but the health check, and profiles none",
    (env) => {
      vi.stubEnv('SENTRY_DSN', 'https://key@sentry.example/1');
      vi.stubEnv('VERCEL_ENV', env);
      initSentry();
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
      expect((options?.integrations as Array<{ name: string }>).map((i) => i.name)).toEqual(['Http', 'ConsoleLogs']);
      expect(options?.profileSessionSampleRate).toBeUndefined();
      expect(options?.transport).toBeUndefined();
    },
  );

  it('initSentry takes a transport of its own, for tests', () => {
    const transport = vi.fn();
    initSentry({ transport });
    expect(vi.mocked(Sentry.init).mock.calls[0][0]?.transport).toBe(transport);
  });

  it('collects no user, cookies, bodies, query strings, GraphQL variables, model text, database values or local variables', () => {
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

  it("instrumentClaude traces Claude's client through Sentry's own wrapper", () => {
    const client = { messages: {} };
    expect(instrumentClaude(client)).toBe(client);
    expect(vi.mocked(Sentry.instrumentAnthropicAiClient)).toHaveBeenCalledExactlyOnceWith(client);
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
