import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { BrowserOptions, ErrorEvent } from '@sentry/react';

const dsn = vi.hoisted((): { value: string | undefined } => ({ value: 'https://key@o1.ingest.sentry.io/1' }));
const client = vi.hoisted(() => ({ getDsn: () => dsn.value, on: vi.fn<(hook: string, callback: unknown) => void>() }));
const sentry = vi.hoisted(() => ({
  init: vi.fn<(options: BrowserOptions) => void>(),
  addIntegration: vi.fn(),
  browserTracingIntegration: vi.fn<(options?: object) => { name: string }>(() => ({ name: 'BrowserTracing' })),
  consoleLoggingIntegration: vi.fn<(options?: object) => { name: string }>(() => ({ name: 'ConsoleLogs' })),
  getClient: vi.fn(() => client),
  spanToJSON: (span: { json: object }) => span.json,
}));
const integration = vi.hoisted(() => ({
  name: 'Replay',
  flush: vi.fn(() => Promise.resolve()),
  getReplayId: vi.fn((): string | undefined => 'replay-1'),
}));
const lazy = vi.hoisted(() => ({
  replayIntegration: vi.fn(() => integration),
}));
vi.mock('@sentry/react', () => sentry);
vi.mock('../sentryReplay', () => lazy);
const graphql = vi.hoisted(() => ({ endStartupTrace: vi.fn(), startupPath: '/' }));
vi.mock('../client/graphql', () => graphql);

/** A fresh instrument.ts (it initialises Sentry on import) and its init options. */
async function instrument() {
  vi.resetModules();
  const module = await import('../instrument');
  const options = sentry.init.mock.calls.at(-1)![0];
  const beforeSend = (event: ErrorEvent) => options.beforeSend!(event, {}) as Promise<ErrorEvent | null>;
  return { ...module, options, beforeSend };
}

const thrown: ErrorEvent = {
  type: undefined,
  level: 'error',
  exception: { values: [{ type: 'Error', value: 'boom' }] },
};
// The SDK attaches a stack to a message as a synthetic exception.
const warning: ErrorEvent = {
  type: undefined,
  level: 'warning',
  message: 'rules chat request timed out',
  exception: { values: [{ value: 'rules chat request timed out', mechanism: { type: 'generic', synthetic: true } }] },
};
const failed: ErrorEvent = { type: undefined, level: 'error', message: 'rules chat request failed: HTTP 502' };

/**
 * Settles imports and promises: Vitest waits on loading imports, so
 * "nothing loaded" holds.
 */
const settle = () => vi.dynamicImportSettled();

describe('instrument', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dsn.value = 'https://key@o1.ingest.sentry.io/1';
    integration.getReplayId.mockReturnValue('replay-1');
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.doMock('../sentryReplay', () => lazy);
    vi.useRealTimers();
  });

  it("keeps an emailed link's token out of every event, span, log and breadcrumb", async () => {
    const { options, beforeSend } = await instrument();
    const url = 'https://games.example/approve?id=sug-1&token=secret';
    const event = await beforeSend({ ...warning, request: { url } });
    expect(event?.request?.url).toBe('https://games.example/approve?id=sug-1');
    const span = {
      trace_id: 't',
      span_id: 's',
      name: 'GET /approve?token=secret',
      start_timestamp: 1,
      status: 'ok' as const,
      is_segment: true,
      attributes: {
        'url.full': url,
        'url.query': 'id=sug-1&token=secret',
        count: 3,
        list: [url],
        'http.request.header.accept': ['*/*'],
        'http.request.header.accept-language': ['en-GB'],
        'http.response.header.server-timing': ['total;dur=1'],
        'http.response.header.set-cookie': ['[Filtered]'],
        'http.request.header.cookie\nx': ['secret'],
      },
    };
    expect(options.beforeSendSpan!(span)).toEqual({
      ...span,
      name: 'GET /approve?token=[Filtered]',
      attributes: {
        'url.full': 'https://games.example/approve?id=sug-1&token=[Filtered]',
        'url.query': 'id=sug-1&token=[Filtered]',
        count: 3,
        list: ['https://games.example/approve?id=sug-1&token=[Filtered]'],
        // Only the headers listed, by their exact names.
        'http.request.header.accept': ['*/*'],
        'http.response.header.server-timing': ['total;dur=1'],
      },
    });
    expect(
      options.beforeSendLog!({ level: 'warn', message: `failed at ${url}`, attributes: { 'page.url': url, n: 1 } }),
    ).toEqual({
      level: 'warn',
      message: 'failed at https://games.example/approve?id=sug-1&token=[Filtered]',
      attributes: { 'page.url': 'https://games.example/approve?id=sug-1&token=[Filtered]', n: 1 },
    });
    expect(options.beforeSendLog!({ level: 'error', message: 'plain' })).toEqual({ level: 'error', message: 'plain' });
    // An error logged as one of a console line's values, and a URL-encoded token inside another link.
    const encoded = encodeURIComponent('/deny?id=sug-1&token=secret');
    expect(
      options.beforeSendLog!({
        level: 'error',
        message: 'x',
        attributes: {
          'sentry.message.parameter.0': { message: `at ${url}`, stack: [`/sign-in?callbackURL=${encoded}`] },
        },
      }),
    ).toEqual({
      level: 'error',
      message: 'x',
      attributes: {
        'sentry.message.parameter.0': {
          message: 'at https://games.example/approve?id=sug-1&token=[Filtered]',
          stack: ['/sign-in?callbackURL=%2Fdeny%3Fid%3Dsug-1%26token%3D[Filtered]'],
        },
      },
    });
    // Spans stream: the SDK ignores beforeSendTransaction.
    expect(options).not.toHaveProperty('beforeSendTransaction');
    const crumb = { category: 'navigation', data: { from: '/', to: '/deny?token=secret', url } };
    expect(options.beforeBreadcrumb!(crumb)).toEqual({
      category: 'navigation',
      data: { from: '/', to: '/deny', url: 'https://games.example/approve?id=sug-1' },
    });
    expect(options.beforeBreadcrumb!({ category: 'ui.click' })).toEqual({ category: 'ui.click' });
    // A tapped element's label can name a player (#626): a click keeps the bare attribute.
    expect(
      options.beforeBreadcrumb!({ category: 'ui.click', message: 'div > button.chip[aria-label="Priya: Grey"]' }),
    ).toEqual({ category: 'ui.click', message: 'div > button.chip[aria-label]' });
    expect(options.beforeBreadcrumb!({ category: 'console', message: '[title="kept"]' })).toEqual({
      category: 'console',
      message: '[title="kept"]',
    });
    expect(options.beforeBreadcrumb!({ category: 'fetch', data: { status_code: 200 } })).toEqual({
      category: 'fetch',
      data: { status_code: 200 },
    });
  });

  it('traces every visit, sends console warnings and errors as logs, and records replay only after an error', async () => {
    const { options } = await instrument();
    expect(options.tracesSampleRate).toBe(1);
    expect(options.replaysSessionSampleRate).toBe(0);
    expect(options.replaysOnErrorSampleRate).toBe(1.0);
    expect(sentry.consoleLoggingIntegration).toHaveBeenCalledWith({ levels: ['warn', 'error'] });
    // Replay isn't set up at start-up: its code stays out of the main bundle.
    expect(options.integrations).toEqual([{ name: 'BrowserTracing' }, { name: 'ConsoleLogs' }]);
    expect(lazy.replayIntegration).not.toHaveBeenCalled();
    expect(sentry.addIntegration).not.toHaveBeenCalled();
  });

  it('keeps personal data out: no user, cookies, bodies, query strings or GraphQL variables, and only the headers listed', async () => {
    const { options } = await instrument();
    expect(options.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { allow: ['accept', 'content-type', 'user-agent'] },
        response: { allow: ['content-type', 'content-length', 'cache-control', 'server-timing'] },
      },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: true, variables: false },
      genAI: { inputs: false, outputs: false },
      stackFrameVariables: false,
    });
    // Outside Vercel's build there's no environment to name, and Sentry says production.
    expect(options.environment).toBeUndefined();
  });

  it('names a page load by the route of the page the visit began on, from the route list, wherever it is now', async () => {
    // The visit began on a rulebook; by the time Sentry loads, it's on the home page.
    graphql.startupPath = '/rules/catan/expansion';
    window.history.replaceState(null, '', '/');
    await instrument();
    const [options] = sentry.browserTracingIntegration.mock.calls[0] as [
      { beforeStartSpan: (o: object) => { name: string }; ignoreResourceSpans: string[] },
    ];
    const namePageLoad = options.beforeStartSpan;
    expect(namePageLoad({ name: '/pageload', op: 'pageload', attributes: { a: 1 } })).toEqual({
      name: '/rules/:slug/:part?',
      op: 'pageload',
      attributes: { a: 1 },
    });
    // A navigation's is named once it starts, below.
    expect(namePageLoad({ name: '/navigation', op: 'navigation' })).toEqual({ name: '/navigation', op: 'navigation' });
    graphql.startupPath = '/no/such/page';
    await instrument();
    const [again] = sentry.browserTracingIntegration.mock.calls[1] as [
      { beforeStartSpan: (o: object) => { name: string } },
    ];
    expect(again.beforeStartSpan({ name: '/pageload', op: 'pageload' }).name).toBe('*');
    graphql.startupPath = '/';
  });

  it("sends no span for each image: the lazy-loaded box art's would be most of a visit's", async () => {
    await instrument();
    const [options] = sentry.browserTracingIntegration.mock.calls[0] as [{ ignoreResourceSpans: string[] }];
    expect(options.ignoreResourceSpans).toEqual(['resource.img']);
  });

  it('names a navigation, or a redirect, by the route it goes to, as its span starts', async () => {
    await instrument();
    expect(client.on).toHaveBeenCalledExactlyOnceWith('spanStart', expect.any(Function));
    const nameNavigation = client.on.mock.calls[0][1] as (span: never) => void;
    const span = (attributes: Record<string, unknown>) => ({ json: { attributes }, updateName: vi.fn() });
    const navigation = span({ 'sentry.op': 'navigation', 'url.path': '/score/hearts' });
    nameNavigation(navigation as never);
    expect(navigation.updateName).toHaveBeenCalledExactlyOnceWith('/score/:slug/:part?');
    const redirect = span({ 'sentry.op': 'navigation.redirect', 'url.path': '/sign-in' });
    nameNavigation(redirect as never);
    expect(redirect.updateName).toHaveBeenCalledExactlyOnceWith('/sign-in');
    for (const other of [
      span({ 'sentry.op': 'http.client', 'url.path': '/api/graphql' }),
      span({ 'sentry.op': 'navigation' }),
    ]) {
      nameNavigation(other as never);
      expect(other.updateName).not.toHaveBeenCalled();
    }
  });

  it("ends the page's start-up trace once the SDK is in, which traces the page's requests from then on", async () => {
    await instrument();
    expect(graphql.endStartupTrace).toHaveBeenCalledOnce();
    expect(sentry.init.mock.invocationCallOrder[0]).toBeLessThan(graphql.endStartupTrace.mock.invocationCallOrder[0]);
  });

  it('loads replay on the first error, once, records the rest of the session and links the error to it', async () => {
    const { beforeSend } = await instrument();
    const first = await beforeSend({ ...thrown });
    expect(lazy.replayIntegration).toHaveBeenCalledOnce();
    expect(sentry.addIntegration).toHaveBeenCalledExactlyOnceWith(integration);
    // From buffering to recording the session, once it's set up.
    expect(integration.flush).toHaveBeenCalledExactlyOnceWith();
    expect(sentry.addIntegration.mock.invocationCallOrder[0]).toBeLessThan(
      integration.flush.mock.invocationCallOrder[0],
    );
    expect(first).toEqual({ ...thrown, tags: { replayId: 'replay-1' } });

    const second = await beforeSend({ ...thrown, tags: { slug: 'catan' } });
    expect(second?.tags).toEqual({ slug: 'catan', replayId: 'replay-1' });
    expect(lazy.replayIntegration).toHaveBeenCalledOnce();
    expect(integration.flush).toHaveBeenCalledOnce();
  });

  it("records no replay on a poll page, whose address is the poll's whole secret", async () => {
    window.history.replaceState(null, '', '/poll/0123456789abcdef');
    try {
      const { beforeSend } = await instrument();
      await beforeSend({ ...thrown });
      await settle();
      expect(lazy.replayIntegration).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('stops a replay already running as the page goes to a poll', async () => {
    const stop = vi.fn(() => Promise.resolve());
    lazy.replayIntegration.mockReturnValueOnce({ ...integration, stop } as typeof integration);
    const { beforeSend } = await instrument();
    await beforeSend({ ...thrown });
    const onSpan = client.on.mock.calls[0][1] as (span: never) => void;
    const span = (path: string) =>
      ({ json: { attributes: { 'sentry.op': 'navigation', 'url.path': path } }, updateName: vi.fn() }) as never;
    onSpan(span('/sign-in'));
    expect(stop).not.toHaveBeenCalled();
    onSpan(span('/poll/0123456789abcdef'));
    expect(stop).toHaveBeenCalledExactlyOnceWith({ flush: false });
  });

  it('starts replay for a message at error level, but never for a warning', async () => {
    const { beforeSend } = await instrument();
    await expect(beforeSend({ ...warning })).resolves.toEqual(warning);
    await settle();
    expect(lazy.replayIntegration).not.toHaveBeenCalled();

    await expect(beforeSend({ ...failed })).resolves.toEqual({ ...failed, tags: { replayId: 'replay-1' } });
    expect(lazy.replayIntegration).toHaveBeenCalledOnce();
  });

  it.each<[string, ErrorEvent]>([
    ['a fatal message', { type: undefined, level: 'fatal', message: 'down' }],
    [
      'an exception with no level (Sentry reads it as an error)',
      { type: undefined, exception: { values: [{ type: 'Error' }] } },
    ],
  ])('starts replay for %s', async (_, event) => {
    const { beforeSend } = await instrument();
    await beforeSend(event);
    expect(lazy.replayIntegration).toHaveBeenCalledOnce();
  });

  it.each(['info', 'debug', 'log'] as const)('never starts replay for a message at %s level', async (level) => {
    const { beforeSend } = await instrument();
    await beforeSend({ type: undefined, level, message: 'note' });
    await settle();
    expect(lazy.replayIntegration).not.toHaveBeenCalled();
  });

  it('records nothing without a DSN', async () => {
    dsn.value = undefined;
    const { beforeSend } = await instrument();
    await expect(beforeSend({ ...thrown })).resolves.toEqual(thrown);
    await settle();
    expect(lazy.replayIntegration).not.toHaveBeenCalled();
  });

  it('sends the error untagged when replay has no id', async () => {
    integration.getReplayId.mockReturnValue(undefined);
    const { beforeSend } = await instrument();
    await expect(beforeSend({ ...thrown })).resolves.toEqual(thrown);
  });

  it('goes without replay when its code fails to load, and tries again on a later error', async () => {
    vi.doMock('../sentryReplay', () => {
      throw new Error('offline');
    });
    const { beforeSend } = await instrument();
    await expect(beforeSend({ ...thrown })).resolves.toEqual(thrown);
    expect(sentry.addIntegration).not.toHaveBeenCalled();

    vi.doMock('../sentryReplay', () => lazy);
    await beforeSend({ ...thrown });
    expect(sentry.addIntegration).toHaveBeenCalledExactlyOnceWith(integration);
  });

  it('never builds a second replay once one was built, even if it failed after', async () => {
    integration.flush.mockRejectedValueOnce(new Error('upload failed'));
    const { beforeSend } = await instrument();
    await beforeSend({ ...thrown });
    await settle();
    await beforeSend({ ...thrown });
    expect(lazy.replayIntegration).toHaveBeenCalledOnce();
  });

  it('never builds a second replay when adding it threw', async () => {
    sentry.addIntegration.mockImplementationOnce(() => {
      throw new Error('Multiple instances');
    });
    const { beforeSend } = await instrument();
    await expect(beforeSend({ ...thrown })).resolves.toEqual(thrown);
    await beforeSend({ ...thrown });
    expect(lazy.replayIntegration).toHaveBeenCalledOnce();
  });

  it('sends the error after a few seconds if replay is slow to load', async () => {
    vi.doMock('../sentryReplay', () => new Promise(() => {}));
    const { beforeSend } = await instrument();
    vi.useFakeTimers();
    const sent = beforeSend({ ...thrown });
    await vi.advanceTimersByTimeAsync(2999);
    let done = false;
    void sent.then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(sent).resolves.toEqual(thrown);
  });

  describe('after a reload', () => {
    const save = (session: object | string) =>
      sessionStorage.setItem('sentryReplaySession', typeof session === 'string' ? session : JSON.stringify(session));
    const minutesAgo = (minutes: number) => Date.now() - minutes * 60 * 1000;

    it('carries on a replay this tab was recording', async () => {
      save({ id: 'r', segmentId: 3, started: minutesAgo(20), lastActivity: minutesAgo(1) });
      await instrument();
      await settle();
      expect(sentry.addIntegration).toHaveBeenCalledExactlyOnceWith(integration);
    });

    it.each([
      ['buffering only, never sent', { segmentId: 0, started: minutesAgo(5), lastActivity: minutesAgo(1) }],
      ['idle too long', { segmentId: 3, started: minutesAgo(30), lastActivity: minutesAgo(16) }],
      ["past replay's hour", { segmentId: 3, started: minutesAgo(61), lastActivity: minutesAgo(1) }],
      ['unreadable', '{not json'],
    ])('starts nothing for a stored session %s', async (_, session) => {
      save(session);
      await instrument();
      await settle();
      expect(lazy.replayIntegration).not.toHaveBeenCalled();
    });

    it('starts nothing without a DSN', async () => {
      dsn.value = undefined;
      save({ segmentId: 3, started: minutesAgo(5), lastActivity: minutesAgo(1) });
      await instrument();
      await settle();
      expect(lazy.replayIntegration).not.toHaveBeenCalled();
    });
  });
});
