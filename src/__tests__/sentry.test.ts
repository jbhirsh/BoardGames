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
import { DrizzleQueryError } from 'drizzle-orm';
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
    // A message that is not text (as the SDK may hand over) goes through as it is.
    const template = Object.assign(new String('hi %s'), { __sentry_template_string__: 'hi %s' });
    expect(scrubLog({ level: 'info', message: template as never }).message).toBe(template);
    expect(scrubLog({ level: 'info', message: undefined as never }).message).toBeUndefined();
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

  /** The scrubs initSentry hands the SDK, as it calls them. */
  const hooks = () => {
    initSentry();
    const [options] = vi.mocked(Sentry.init).mock.calls[0];
    return {
      beforeSend: options!.beforeSend as (event: Sentry.ErrorEvent) => Sentry.ErrorEvent,
      beforeSendSpan: options!.beforeSendSpan as unknown as (span: { attributes: Record<string, unknown> }) => {
        attributes: Record<string, unknown>;
      },
    };
  };

  it('beforeSend scrubs every text of an event that can quote what failed', () => {
    const event = {
      type: undefined,
      message: 'asked by a@b.com',
      exception: { values: [{ value: 'token=abc failed' }, { value: 'mail c@d.org' }] },
      breadcrumbs: [
        { message: 'GET /x?token=abc', data: { who: 'e@f.net', params: [1] } },
        { message: 'second', data: { n: 1 } },
      ],
      request: { headers: { 'User-Agent': 'ua', Accept: 'a', 'Accept-Language': 'en', Cookie: 'c', 'X-Secret': 's' } },
    } as unknown as Sentry.ErrorEvent;
    const out = hooks().beforeSend(event) as unknown as typeof event & Record<string, unknown>;
    expect(out).toEqual({
      type: undefined,
      message: 'asked by [Filtered]',
      exception: { values: [{ value: 'token=[Filtered] failed' }, { value: 'mail [Filtered]' }] },
      breadcrumbs: [
        { message: 'GET /x?token=[Filtered]', data: { who: '[Filtered]', params: '[Filtered]' } },
        { message: 'second', data: { n: 1 } },
      ],
      request: { headers: { 'User-Agent': 'ua', Accept: 'a' } },
    });
  });

  it('beforeSend leaves alone what an event does not have', () => {
    const { beforeSend } = hooks();
    const bare = {} as Sentry.ErrorEvent;
    expect(beforeSend(bare)).toEqual({});
    const sparse = beforeSend({
      exception: { values: [{ type: 'Error' }] },
      breadcrumbs: [{ category: 'console' }],
    } as Sentry.ErrorEvent);
    expect(sparse.exception?.values?.[0]).toEqual({ type: 'Error' });
    expect(sparse.breadcrumbs?.[0]).toEqual({ category: 'console' });
    expect(Object.hasOwn(sparse.breadcrumbs![0], 'data')).toBe(false);
    expect(sparse.message).toBeUndefined();
  });

  it('beforeSendSpan keeps a header attribute only when its name is listed for its direction', () => {
    const attributes = {
      'http.request.header.user-agent': 'ua',
      'http.request.header.USER-AGENT': 'ua2',
      'http.request.header.cache-control': 'no',
      'http.request.header.cookie': 'secret',
      'http.response.header.cache-control': 'no-store',
      'http.response.header.server-timing': 'total;dur=1',
      'http.response.header.user-agent': 'no',
      'http.response.header.set-cookie': 'secret',
      'x.http.request.header.cookie': 'elsewhere',
      'http.request.header.x\ny': 'odd',
      'http.url': '/api/graphql',
      'sentry.op': 'http.server',
    };
    const out = hooks().beforeSendSpan({ attributes, name: 'span' } as never) as unknown as {
      attributes: Record<string, unknown>;
      name: string;
    };
    expect(out.name).toBe('span');
    expect(Object.keys(out.attributes)).toEqual([
      'http.request.header.user-agent',
      'http.request.header.USER-AGENT',
      'http.response.header.cache-control',
      'http.response.header.server-timing',
      'x.http.request.header.cookie',
      'http.request.header.x\ny',
      'http.url',
      'sentry.op',
    ]);
  });

  describe('reportError, for an error with a failed query in its chain', () => {
    const failed = (cause?: unknown) => {
      const err = new DrizzleQueryError('select 1 where a = ?', ['secret'], cause as Error);
      err.stack = `${err.name}: ${err.message}\n    at first (a.ts:1:1)\n    at second (b.ts:2:2)`;
      return err;
    };
    const reported = async (err: unknown) => {
      await reportError('label:', err);
      return vi.mocked(Sentry.captureException).mock.calls[0][0] as Error;
    };

    it('reports it by its SQL alone, with its own frames and its cause', async () => {
      const cause = new Error('db down');
      const safe = await reported(failed(cause));
      expect(safe).not.toBeInstanceOf(DrizzleQueryError);
      expect(safe.name).toBe('DrizzleQueryError');
      expect(safe.message).toBe('Failed query: select 1 where a = ?');
      expect(safe.cause).toBe(cause);
      expect(safe.stack).toBe(
        'DrizzleQueryError: Failed query: select 1 where a = ?\n    at first (a.ts:1:1)\n    at second (b.ts:2:2)',
      );
    });

    it('reports one with no stack by its first line alone', async () => {
      const err = failed();
      err.stack = undefined;
      expect((await reported(err)).stack).toBe('DrizzleQueryError: Failed query: select 1 where a = ?');
    });

    it("swaps one under another error's cause, and leaves an error with no cause without one", async () => {
      const outer = new Error('outer', { cause: failed() });
      const safe = await reported(outer);
      expect(safe).toBe(outer);
      expect((safe.cause as Error).message).toBe('Failed query: select 1 where a = ?');
      expect((safe.cause as Error).stack).not.toContain('secret');
      vi.mocked(Sentry.captureException).mockClear();
      const plain = new Error('plain');
      expect(await reported(plain)).toBe(plain);
      expect(Object.hasOwn(plain, 'cause')).toBe(false);
      const same = new Error('same', { cause: 'text' });
      expect((await reportedAgain(same)).cause).toBe('text');
    });

    const reportedAgain = async (err: unknown) => {
      vi.mocked(Sentry.captureException).mockClear();
      return reported(err);
    };
  });
});
