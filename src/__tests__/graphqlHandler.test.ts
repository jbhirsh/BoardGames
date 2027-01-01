// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { Readable } from 'node:stream';

// api/_api.ts only wires the real services into the server; the server
// itself (createApi) is driven through graphqlApi.test.ts and the rest.
const yoga = vi.hoisted(() => ({
  calls: [] as Array<{ req: unknown; waitUntil: (work: Promise<void> | void) => void }>,
  deferred: undefined as Promise<void> | undefined,
  answer: undefined as ((res: ServerResponse) => void) | undefined,
}));

vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  init: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  flush: vi.fn(() => Promise.resolve(true)),
}));

// A test handler for Better Auth: what reaches it and throwing behavior.
const signIn = vi.hoisted(() => ({
  requests: [] as Request[],
  fail: undefined as Error | undefined,
}));

vi.mock('../../api/_auth.js', async () => ({
  // Better Auth's own adapter to Node, which _auth.ts passes on to _api.ts.
  toNodeHandler: (await import('better-auth/node')).toNodeHandler,
  auth: vi.fn(() => {
    if (signIn.fail) return Promise.reject(signIn.fail);
    return Promise.resolve({
      handler: (request: Request) => {
        signIn.requests.push(request);
        return Promise.resolve(Response.json({ ok: true }, { headers: { 'set-cookie': 'a=1; Path=/' } }));
      },
    });
  }),
  ownerSessionReader: vi.fn(() => vi.fn(() => Promise.resolve({ owner: false }))),
}));

// The handler's close wait's limit, and each phase, as spies of the real ones.
vi.mock('node:timers/promises', async (importActual) => {
  const actual = await importActual<typeof import('node:timers/promises')>();
  return { ...actual, setTimeout: vi.fn(actual.setTimeout) };
});

vi.mock('../../api/_lib/timing.js', async (importActual) => {
  const actual = await importActual<typeof import('../../api/_lib/timing.js')>();
  return { ...actual, phase: vi.fn(actual.phase), phaseSync: vi.fn(actual.phaseSync) };
});

// The services the function wires in, each a spy: what realDeps() hands them.
vi.mock('../../api/_lib/bgg.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/bgg.js')>()),
  lookupGame: vi.fn(() => Promise.resolve({ found: false })),
  lookupById: vi.fn(() => Promise.resolve({ found: false })),
  lookupRpgFamily: vi.fn(() => Promise.resolve({ found: false })),
  searchGames: vi.fn(() => Promise.resolve([])),
  bggSpelling: vi.fn(() => Promise.resolve(null)),
  fetchBggItem: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../api/_lib/editions.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/editions.js')>()),
  fetchCovers: vi.fn(() => Promise.resolve({ outcome: 'none' as const })),
}));

vi.mock('../../api/_lib/rulesAssistant.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/rulesAssistant.js')>()),
  assembleRulesText: vi.fn(() => Promise.resolve('the rules')),
}));

// The database the rules text is read from, and its reader.
const rules = vi.hoisted(() => ({ db: { the: 'database' }, reader: { the: 'reader' } }));

vi.mock('../../api/_db/client.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_db/client.js')>()),
  database: vi.fn(() => Promise.resolve(rules.db)),
}));

vi.mock('../../api/_db/rulesText.js', () => ({ rulesTextReader: vi.fn(() => rules.reader) }));

vi.mock('../../api/_lib/rateLimit.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/rateLimit.js')>()),
  getLimiter: vi.fn(() => null),
}));

// Blob's client, as a removal's file deletes reach it: a listing in two pages, and each delete.
const blob = vi.hoisted(() => ({
  pages: [
    { blobs: [{ pathname: 'art/seti-0123456789ab.webp' }], hasMore: true, cursor: 'next' },
    { blobs: [{ pathname: 'art/seti-2-0123456789ab.webp' }], hasMore: false },
  ],
}));

vi.mock('@vercel/blob', () => ({
  list: vi.fn(({ cursor }: { cursor?: string }) => Promise.resolve(blob.pages[cursor ? 1 : 0])),
  del: vi.fn(async () => {}),
}));

vi.mock('../../api/_resolvers/index.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_resolvers/index.js')>()),
  createApi: vi.fn(() =>
    vi.fn((req: unknown, res: ServerResponse, ctx: { waitUntil: (work: Promise<void> | void) => void }) => {
      yoga.calls.push({ req, waitUntil: ctx.waitUntil });
      yoga.answer?.(res);
      if (yoga.deferred) {
        ctx.waitUntil(undefined);
        ctx.waitUntil(yoga.deferred);
      }

      return Promise.resolve();
    }),
  ),
}));

// A poll's preview answers, as spies: pollPreview.test.ts reads the real ones.
vi.mock('../../api/_resolvers/pollPreview.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_resolvers/pollPreview.js')>()),
  pollPage: vi.fn(() => Promise.resolve({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<page>' })),
  pollPicture: vi.fn(() => Promise.resolve({ status: 404, headers: {}, body: 'none' })),
}));

import handler from '../../api/_api';
import { pollPage, pollPicture } from '../../api/_resolvers/pollPreview.js';
import { getLimiter } from '../../api/_lib/rateLimit.js';
import { bggSpelling, fetchBggItem, lookupById, lookupGame, lookupRpgFamily, searchGames } from '../../api/_lib/bgg.js';
import { fetchCovers } from '../../api/_lib/editions.js';
import { assembleRulesText } from '../../api/_lib/rulesAssistant.js';
import { rulesTextReader } from '../../api/_db/rulesText.js';
import { phase, phaseSync } from '../../api/_lib/timing.js';
import { setTimeout as delay } from 'node:timers/promises';
import { createApi } from '../../api/_resolvers/index.js';
import type { ApiDeps } from '../../api/_resolvers/context';

// Read before any test clears the mocks: the function builds them on import.
const limiterCalls = vi.mocked(getLimiter).mock.calls.map((call) => [...call]);
const apiOptions = vi.mocked(createApi).mock.calls[0][1];
const getDeps = vi.mocked(createApi).mock.calls[0][0];

function nodeRes() {
  const res = {
    status: 0,
    headersSent: false,
    headers: {} as Record<string, unknown>,
    body: '',
    setHeader(name: string, value: unknown) {
      res.headers[name] = value;
    },
    writeHead(status: number, headers: Record<string, unknown> = {}) {
      res.status = status;
      Object.assign(res.headers, headers);
      res.headersSent = true;
      return res;
    },
    end(body: string) {
      res.body = body;
      return res;
    },
  };
  return res;
}

const call = (method: string, headers: Record<string, string> = {}) => {
  const res = nodeRes();
  return handler({ method, headers } as IncomingMessage, res as unknown as ServerResponse).then(() => res);
};

describe('api/_api.ts', () => {
  beforeEach(() => {
    yoga.calls = [];
    yoga.deferred = undefined;
    yoga.answer = undefined;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('keeps each per-IP budget, and one daily chat budget of 500 with a short database timeout', () => {
    expect(limiterCalls).toEqual(
      expect.arrayContaining([
        ['votes', 30, 60],
        ['suggestions', 5, 3600],
        ['chat', 10, 60, { timeoutMs: 2000 }],
        ['chat-global', 500, 86400, { timeoutMs: 2000, failClosed: true }],
      ]),
    );
  });

  it('refuses a POST that arrived as anything but JSON, before Yoga sees it', async () => {
    for (const type of ['application/x-www-form-urlencoded', 'text/plain', '']) {
      const res = await call('POST', type ? { 'content-type': type } : {});
      expect(res.status).toBe(415);
      expect(JSON.parse(res.body)).toEqual({ errors: [{ message: 'Requests must be sent as JSON' }] });
    }
    expect(yoga.calls).toEqual([]);
  });

  it("answers a malformed JSON body with a 400, not the parser's stack", async () => {
    const res = nodeRes();
    const req = { method: 'POST', headers: { 'content-type': 'application/json' } };
    // Vercel's lazy body: parsing a malformed body throws when it is read.
    Object.defineProperty(req, 'body', {
      get() {
        throw new SyntaxError('Unexpected token b in JSON at position 1');
      },
    });
    await handler(req as IncomingMessage, res as unknown as ServerResponse);
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body)).toEqual({ errors: [{ message: 'Requests must be valid JSON' }] });
    expect(res.body).not.toContain('SyntaxError');
    expect(yoga.calls).toEqual([]);
  });

  it('hands JSON POSTs and GETs to Yoga', async () => {
    await call('POST', { 'content-type': 'application/json; charset=utf-8' });
    await call('GET');
    expect(yoga.calls).toHaveLength(2);
  });

  it('resolves only once the work left running after the answer is done', async () => {
    let finish = () => {};
    yoga.deferred = new Promise<void>((resolve) => (finish = resolve));
    let done = false;
    const pending = call('POST', { 'content-type': 'application/json' }).then(() => (done = true));
    await vi.waitFor(() => expect(yoga.calls).toHaveLength(1));
    yoga.calls[0].waitUntil(undefined);
    await Promise.resolve();
    expect(done).toBe(false);
    finish();
    await pending;
    expect(done).toBe(true);
  });

  it('waits for every piece of work it was handed, failed or not, and none for a call with nothing', async () => {
    let finishFirst = () => {};
    yoga.deferred = new Promise<void>((resolve) => (finishFirst = resolve));
    let failSecond: (error: Error) => void = () => {};
    const second = new Promise<void>((_resolve, reject) => (failSecond = reject));
    second.catch(() => {}); // the handler attaches its own once Yoga answers
    let outcome = 'running';
    const pending = call('POST', { 'content-type': 'application/json' }).then(
      () => (outcome = 'resolved'),
      () => (outcome = 'rejected'),
    );
    await vi.waitFor(() => expect(yoga.calls).toHaveLength(1));
    yoga.calls[0].waitUntil(second);
    // The second piece fails first: that neither ends the wait nor fails the call.
    failSecond(new Error('background work failed'));
    await Promise.resolve();
    await Promise.resolve();
    expect(outcome).toBe('running');
    finishFirst();
    await pending;
    expect(outcome).toBe('resolved');
    // A call that is handed nothing waits for nothing.
    yoga.deferred = undefined;
    await call('GET');
    expect(yoga.calls).toHaveLength(2);
  });

  // Outcome-equivalent mutants (undefined or stray entries) only show in the list, since
  // allSettled takes anything.
  it('hands exactly the work it was given to allSettled, and an empty list for a call with nothing', async () => {
    const settled = vi.spyOn(Promise, 'allSettled');
    try {
      const work = Promise.resolve();
      yoga.deferred = work;
      await call('POST', { 'content-type': 'application/json' });
      expect(settled).toHaveBeenCalledTimes(1);
      expect(settled.mock.calls[0][0]).toEqual([work]);
      yoga.deferred = undefined;
      settled.mockClear();
      await call('GET');
      expect(settled.mock.calls[0][0]).toEqual([]);
    } finally {
      settled.mockRestore();
    }
  });

  it('keeps waiting, turn after turn, while that work runs', async () => {
    let finish = () => {};
    yoga.deferred = new Promise<void>((resolve) => (finish = resolve));
    let done = false;
    const pending = call('POST', { 'content-type': 'application/json' }).then(() => (done = true));
    await vi.waitFor(() => expect(yoga.calls).toHaveLength(1));
    // A yield to the next turn, not a wait: every microtask has run by then.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);
    finish();
    await pending;
  });

  it('reads the body only of a POST: a GET has none for Vercel to parse', async () => {
    const req = { method: 'GET', headers: {} };
    Object.defineProperty(req, 'body', {
      get() {
        throw new SyntaxError('no body to parse');
      },
    });
    await handler(req as IncomingMessage, nodeRes() as unknown as ServerResponse);
    expect(yoga.calls).toHaveLength(1);
  });

  it('answers a refusal as JSON, in its Content-Type', async () => {
    const res = await call('POST', { 'content-type': 'text/plain' });
    expect(res.headers['Content-Type']).toBe('application/json');
  });

  it('serves the schema for introspection outside production', () => {
    expect(apiOptions).toEqual({ production: false });
  });

  it("hides it in production's function", async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.resetModules();
    const resolvers = await import('../../api/_resolvers/index.js');
    await import('../../api/_api');
    expect(vi.mocked(resolvers.createApi).mock.calls.at(-1)?.[1]).toEqual({ production: true });
  });

  it("puts the request's Server-Timing on a refusal, before Yoga sees it", async () => {
    const res = await call('POST', { 'content-type': 'text/plain' });
    expect(res.status).toBe(415);
    expect(res.headers['Server-Timing']).toMatch(/(^|, )total;dur=[\d.]+$/);
  });

  it("puts the request's Server-Timing on Yoga's answer, beside Yoga's own headers", async () => {
    yoga.answer = (res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
    };
    await call('GET');
    // Not the instance's first request (an earlier test was), so not cold.
    const res = await call('GET');
    expect(res.headers['Server-Timing']).toMatch(/^total;dur=[\d.]+$/);
    expect(res.headers['Content-Type']).toBe('application/json');
  });

  it('puts it on an answer whose headers go out with its body, as Node does for a bare end()', async () => {
    yoga.answer = (res) => {
      res.end('{}');
      // Its socket is no real one, so it never closes on its own; the handler waits for that.
      Object.defineProperty(res, 'closed', { value: true });
    };
    const res = new ServerResponse(new IncomingMessage(new Socket()));
    await handler({ method: 'GET', headers: {} } as IncomingMessage, res);
    expect(res.headersSent).toBe(true);
    expect(res.getHeader('server-timing')).toMatch(/(^|, )total;dur=[\d.]+$/);
  });

  it("waits for an ended answer's close with an unref'd limit, which it stops once the close comes", async () => {
    yoga.answer = (res) => {
      res.end('{}');
    };
    const res = new ServerResponse(new IncomingMessage(new Socket()));
    const handled = handler({ method: 'GET', headers: {} } as IncomingMessage, res);
    await vi.waitFor(() => expect(delay).toHaveBeenCalled());
    const [ms, value, options] = vi.mocked(delay).mock.calls.at(-1)!;
    expect([ms, value]).toEqual([2000, undefined]);
    expect(Object.keys(options ?? {}).sort()).toEqual(['ref', 'signal']);
    expect(options?.ref).toBe(false);
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.signal?.aborted).toBe(false);
    res.emit('close');
    await handled;
    expect(options?.signal?.aborted).toBe(true);
  });

  it('builds the services once, from the environment', () => {
    vi.stubEnv('SUGGESTIONS_TO', 'jess@example.com');
    vi.stubEnv('RESEND_API_KEY', '');
    const deps = getDeps();
    expect(getDeps()).toBe(deps);
    // No database here, so the chat's spend meter, like its limiters, is off.
    expect(deps.chat.spend).toBeNull();
    expect(deps.suggestions.mailer).toBeNull();
    expect(deps.suggestions.lookup).toEqual(expect.any(Function));
    expect(deps.suggestions.spelling).toEqual(expect.any(Function));
    expect(deps.suggestions.db).toBe(deps.db);
    expect(deps.limiters).toEqual({ votes: null, suggest: null });
    expect(deps.ownerSession).toEqual(expect.any(Function));
  });

  it("times each of the polls' calls as a phase of its own", async () => {
    vi.stubEnv('BGG_API_TOKEN', 'bgg-token');
    const deps = getDeps();
    vi.mocked(phase).mockClear();
    await deps.polls.search!('azul');
    expect(searchGames).toHaveBeenCalledWith('azul', 'bgg-token', fetch, 6000);
    await deps.polls.lookupById!(230802);
    expect(lookupById).toHaveBeenCalledWith(230802, 'bgg-token', fetch, 6000);
    expect(vi.mocked(phase).mock.calls.map(([name]) => name)).toEqual(['bgg.poll-search', 'bgg.poll-lookup-by-id']);
  });

  it('hands each service its token, fetch and time limit, each call a phase', async () => {
    vi.stubEnv('BGG_API_TOKEN', 'bgg-token');
    const deps = getDeps();
    vi.mocked(phase).mockClear();
    vi.mocked(phaseSync).mockClear();
    await deps.suggestions.lookup!('Azul');
    expect(lookupGame).toHaveBeenCalledWith('Azul', 'bgg-token', fetch, 6000, undefined);
    await deps.suggestions.lookup!('Azul', true);
    expect(lookupGame).toHaveBeenCalledWith('Azul', 'bgg-token', fetch, 6000, true);
    await deps.suggestions.lookupFamily!(118267);
    expect(lookupRpgFamily).toHaveBeenCalledWith(118267, 'bgg-token', fetch, 6000);
    await deps.suggestions.lookupById!(230802);
    expect(lookupById).toHaveBeenCalledWith(230802, 'bgg-token', fetch, 6000, undefined);
    await deps.suggestions.lookupById!(472442, true);
    expect(lookupById).toHaveBeenCalledWith(472442, 'bgg-token', fetch, 6000, true);
    await deps.suggestions.spelling!('Azull');
    expect(bggSpelling).toHaveBeenCalledWith('Azull', 'bgg-token', fetch, 3000);
    await deps.suggestions.item!(230802);
    expect(fetchBggItem).toHaveBeenCalledWith(230802, fetch, 4000);
    const deadline = new AbortController().signal;
    await deps.suggestions.covers!(230802, deadline);
    expect(fetchCovers).toHaveBeenCalledWith(230802, 'bgg-token', fetch, deadline);
    expect(await deps.chat.assembleRulesText('catan', ['seafarers'])).toBe('the rules');
    expect(rulesTextReader).toHaveBeenCalledWith(rules.db);
    expect(assembleRulesText).toHaveBeenCalledWith(rules.reader, 'catan', ['seafarers']);
    expect(vi.mocked(phase).mock.calls.map(([name]) => name)).toEqual([
      'bgg.lookup',
      'bgg.lookup',
      'bgg.lookup-family',
      'bgg.lookup-by-id',
      'bgg.lookup-by-id',
      'bgg.spelling',
      'bgg.item',
      'bgg.covers',
      'rules.text',
    ]);
    expect(phaseSync).not.toHaveBeenCalled();
  });
});

/** A Node response as Better Auth's adapter writes one. */
function streamRes() {
  const res = {
    statusCode: 0,
    headersSent: false,
    destroyed: false,
    headers: {} as Record<string, unknown>,
    body: '',
    setHeader(name: string, value: unknown) {
      res.headers[name] = value;
    },
    getHeaderNames: () => Object.keys(res.headers),
    removeHeader(name: string) {
      Reflect.deleteProperty(res.headers, name);
    },
    writeHead(status: number, headers: Record<string, unknown> = {}) {
      res.statusCode = status;
      Object.assign(res.headers, headers);
      res.headersSent = true;
      return res;
    },
    write(chunk: Uint8Array) {
      res.body += new TextDecoder().decode(chunk);
      return true;
    },
    end(chunk?: string) {
      if (chunk) res.body += chunk;
      res.headersSent = true;
      return res;
    },
    on: () => res,
    off: () => res,
    once: () => res,
  };
  return res;
}

/** A request for Better Auth, as Vercel hands it over: its path as it arrived, and a body to read. */
function authReq(method: string, url: string, headers: Record<string, string>, body?: string) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(body)]), {
    method,
    url,
    headers: { host: 'games.example', 'x-forwarded-proto': 'https', ...headers },
    socket: {},
  });
  return req as unknown as IncomingMessage;
}

describe("api/_api.ts for a poll link's preview", () => {
  const ask = async (method: string, url: string) => {
    const res = nodeRes();
    await handler({ method, url, headers: {} } as IncomingMessage, res as unknown as ServerResponse);
    return res;
  };

  beforeEach(() => {
    yoga.calls = [];
    vi.stubEnv('APP_URL', 'https://games.test');
  });
  afterEach(() => vi.unstubAllEnvs());

  it("answers a poll's link and its picture without Yoga, by the path as it arrived", async () => {
    const page = await ask('GET', '/poll/0123456789abcdef');
    expect(page).toMatchObject({ status: 200, body: '<page>' });
    expect(pollPage).toHaveBeenLastCalledWith(expect.anything(), '0123456789abcdef', 'https://games.test');
    const picture = await ask('HEAD', '/api/poll-image/fedcba9876543210.jpg');
    expect(picture.status).toBe(404);
    expect(pollPicture).toHaveBeenLastCalledWith(expect.anything(), 'fedcba9876543210');
    expect(yoga.calls).toEqual([]);
  });

  it('leaves every other request to Yoga', async () => {
    await ask('GET', '/api/graphql');
    await handler(
      { method: 'POST', url: '/poll/0123456789abcdef', headers: { 'content-type': 'application/json' } } as never,
      nodeRes() as unknown as ServerResponse,
    );
    expect(yoga.calls).toHaveLength(2);
  });
});

describe('api/_api.ts at /api/auth/*', () => {
  beforeEach(() => {
    yoga.calls = [];
    signIn.requests = [];
    signIn.fail = undefined;
  });

  it("hands Better Auth a GET (Google's return), past the JSON-only gate", async () => {
    const res = streamRes();
    await handler(authReq('GET', '/api/auth/callback/google?code=c&state=s', {}), res as unknown as ServerResponse);
    await vi.waitFor(() => expect(res.body).toBe('{"ok":true}'));
    expect(res.statusCode).toBe(200);
    expect(res.headers['set-cookie']).toEqual(['a=1; Path=/']);
    expect(signIn.requests.map((r) => [r.method, r.url])).toEqual([
      ['GET', 'https://games.example/api/auth/callback/google?code=c&state=s'],
    ]);
    expect(yoga.calls).toEqual([]);
  });

  it("times Better Auth's start in the answer's Server-Timing", async () => {
    const res = streamRes();
    await handler(authReq('GET', '/api/auth/ok', {}), res as unknown as ServerResponse);
    await vi.waitFor(() => expect(res.body).toBe('{"ok":true}'));
    expect(res.headers['Server-Timing']).toMatch(/(^|, )auth-init;dur=[\d.]+;start=[\d.]+, total;dur=[\d.]+$/);
  });

  it("times loading sign-in's code on an instance's first sign-in request only", async () => {
    vi.resetModules();
    const fresh = (await import('../../api/_api')).default;
    const first = streamRes();
    await fresh(authReq('GET', '/api/auth/ok', {}), first as unknown as ServerResponse);
    await vi.waitFor(() => expect(first.body).toBe('{"ok":true}'));
    expect(first.headers['Server-Timing']).toMatch(/(^|, )auth\.load;dur=[\d.]+;start=[\d.]+, auth-init;/);
    const second = streamRes();
    await fresh(authReq('GET', '/api/auth/ok', {}), second as unknown as ServerResponse);
    await vi.waitFor(() => expect(second.body).toBe('{"ok":true}'));
    expect(second.headers['Server-Timing']).not.toMatch(/auth\.load/);
  });

  it("puts the Server-Timing on the plain error when Better Auth can't start", async () => {
    signIn.fail = new Error('database out of reach');
    const res = streamRes();
    await handler(authReq('GET', '/api/auth/ok', {}), res as unknown as ServerResponse);
    expect(res.statusCode).toBe(500);
    expect(res.headers['Server-Timing']).toMatch(/(^|, )auth-init;dur=[\d.]+;start=[\d.]+, total;dur=[\d.]+$/);
  });

  it("hands it a POST that isn't JSON, with its body, which Yoga would refuse", async () => {
    const res = streamRes();
    const req = authReq('POST', '/api/auth/sign-out', { 'content-type': 'text/plain' }, 'hello');
    await handler(req, res as unknown as ServerResponse);
    await vi.waitFor(() => expect(res.statusCode).toBe(200));
    expect(await signIn.requests[0].text()).toBe('hello');
    expect(yoga.calls).toEqual([]);
  });

  it('answers a throw with a plain error, and reports it', async () => {
    const sentry = await import('@sentry/node');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    signIn.fail = new Error('BETTER_AUTH_SECRET not set');
    const res = streamRes();
    await handler(authReq('GET', '/api/auth/ok', {}), res as unknown as ServerResponse);
    expect(res.statusCode).toBe(500);
    expect(res.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(res.body)).toEqual({ message: 'Sign-in failed' });
    expect(sentry.captureException).toHaveBeenCalledWith(signIn.fail);
  });

  it('leaves an answer already under way as it is when sending it throws, and reports it', async () => {
    const sentry = await import('@sentry/node');
    vi.mocked(sentry.captureException).mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = new Error('socket closed');
    const res = streamRes();
    // Its head goes out, then the connection fails under it.
    res.writeHead = () => {
      res.headersSent = true;
      throw broken;
    };
    await handler(authReq('GET', '/api/auth/ok', {}), res as unknown as ServerResponse);
    expect(sentry.captureException).toHaveBeenCalledWith(broken);
    expect(res.body).toBe('');
  });

  it("answers a body Vercel can't parse with a plain 400, unreported, never the parser's stack", async () => {
    const sentry = await import('@sentry/node');
    vi.mocked(sentry.captureException).mockClear();
    const res = streamRes();
    // Read already, as Vercel's helpers read it: only the lazy getter is left.
    const req = authReq('POST', '/api/auth/sign-out', { 'content-type': 'application/json' });
    (req as unknown as Readable).destroy();
    Object.defineProperty(req, 'body', {
      get() {
        throw new SyntaxError('Unexpected token b in JSON at position 1');
      },
    });
    await handler(req, res as unknown as ServerResponse);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body)).toEqual({ errors: [{ message: 'Requests must be valid JSON' }] });
    expect(res.body).not.toContain('SyntaxError');
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(signIn.requests).toEqual([]);
  });

  it('keeps the JSON-only gate for everything else, /api/authx included', async () => {
    const res = streamRes();
    await handler(
      authReq('POST', '/api/authx/sign-out', { 'content-type': 'text/plain' }),
      res as unknown as ServerResponse,
    );
    expect(res.statusCode).toBe(415);
    expect(signIn.requests).toEqual([]);
  });
});

describe("a removed game's files", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** The services as the function builds them, from a fresh load under the environment as stubbed. */
  async function freshDeps(): Promise<ApiDeps> {
    vi.resetModules();
    await import('../../api/_api');
    const resolvers = await import('../../api/_resolvers/index.js');
    return vi.mocked(resolvers.createApi).mock.calls.at(-1)![0]();
  }

  it('are deleted on production alone, where the store has a token', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store1_secret');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect((await freshDeps()).suggestions.files).toBeNull();
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
    expect((await freshDeps()).suggestions.files).toBeNull();
  });

  it("go through Blob's client with the token, each call a phase", async () => {
    // Stubbed so the afterEach puts back what the function sets.
    vi.stubEnv('VERCEL_BLOB_RETRIES', undefined);
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store1_secret');
    vi.stubEnv('VERCEL_ENV', 'production');
    const files = (await freshDeps()).suggestions.files!;
    const { list, del } = await import('@vercel/blob');
    const timing = await import('../../api/_lib/timing.js');
    vi.mocked(timing.phase).mockClear();
    expect(await files.list('art/seti-')).toEqual(['art/seti-0123456789ab.webp', 'art/seti-2-0123456789ab.webp']);
    expect(vi.mocked(list).mock.calls.map(([options]) => options?.cursor)).toEqual([undefined, 'next']);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        prefix: 'art/seti-',
        token: 'vercel_blob_rw_store1_secret',
        abortSignal: expect.any(AbortSignal) as unknown,
      }),
    );
    await files.del(['art/seti-0123456789ab.webp', 'rules/seti.pdf']);
    expect(del).toHaveBeenCalledWith(
      ['art/seti-0123456789ab.webp', 'rules/seti.pdf'],
      expect.objectContaining({
        token: 'vercel_blob_rw_store1_secret',
        abortSignal: expect.any(AbortSignal) as unknown,
      }),
    );
    expect(vi.mocked(timing.phase).mock.calls.map(([name]) => name)).toEqual(['blob.load', 'blob.list', 'blob.del']);
    expect(process.env.VERCEL_BLOB_RETRIES).toBe('0');
  });
});
