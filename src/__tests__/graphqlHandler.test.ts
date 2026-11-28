// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { Readable } from 'node:stream';

// api/graphql.ts only wires the real services into the server; the server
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
  flush: vi.fn(async () => true),
}));

// Better Auth (api/_auth.ts) as a handler of the test's own: what reaches
// it, and how the function answers when it throws.
const signIn = vi.hoisted(() => ({
  requests: [] as Request[],
  fail: undefined as Error | undefined,
}));

vi.mock('../../api/_auth.js', () => ({
  auth: vi.fn(async () => {
    if (signIn.fail) throw signIn.fail;
    return {
      handler: async (request: Request) => {
        signIn.requests.push(request);
        return Response.json({ ok: true }, { headers: { 'set-cookie': 'a=1; Path=/' } });
      },
    };
  }),
  ownerSessionReader: vi.fn(() => vi.fn(async () => ({ owner: false }))),
}));

vi.mock('../../api/_lib/rateLimit.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/rateLimit.js')>()),
  getLimiter: vi.fn(() => null),
}));

vi.mock('../../api/_resolvers/index.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_resolvers/index.js')>()),
  createApi: vi.fn(() =>
    vi.fn(async (req: unknown, res: ServerResponse, ctx: { waitUntil: (work: Promise<void> | void) => void }) => {
      yoga.calls.push({ req, waitUntil: ctx.waitUntil });
      yoga.answer?.(res);
      if (yoga.deferred) ctx.waitUntil(yoga.deferred);
    }),
  ),
}));

import handler from '../../api/graphql';
import { getLimiter } from '../../api/_lib/rateLimit.js';
import { createApi } from '../../api/_resolvers/index.js';
import type { ApiDeps } from '../../api/_resolvers/context';

// Read before any test clears the mocks: the function builds them on import.
const limiterCalls = vi.mocked(getLimiter).mock.calls.map((call) => [...call]);
const getDeps = vi.mocked(createApi).mock.calls[0][0] as () => ApiDeps;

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

describe('api/graphql.ts', () => {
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
        ['chat', 10, 60],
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

  it('builds the services once, from the environment', () => {
    vi.stubEnv('GEMINI_API_KEY', 'gemini-key');
    vi.stubEnv('SUGGESTIONS_TO', 'jess@example.com');
    vi.stubEnv('RESEND_API_KEY', '');
    const deps = getDeps();
    expect(getDeps()).toBe(deps);
    expect(deps.chat.apiKey).toBe('gemini-key');
    expect(deps.suggestions.mailer).toBeNull();
    expect(deps.suggestions.lookup).toEqual(expect.any(Function));
    expect(deps.suggestions.spelling).toEqual(expect.any(Function));
    expect(deps.suggestions.db).toBe(deps.db);
    expect(deps.limiters).toEqual({ votes: null, suggest: null });
    expect(deps.ownerSession).toEqual(expect.any(Function));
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
      delete res.headers[name];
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

describe('api/graphql.ts at /api/auth/*', () => {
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
    expect(JSON.parse(res.body)).toEqual({ message: 'Sign-in failed' });
    expect(sentry.captureException).toHaveBeenCalledWith(signIn.fail);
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
