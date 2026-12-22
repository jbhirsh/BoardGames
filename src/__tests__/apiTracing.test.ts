// @vitest-environment node
import { createServer, type Server } from 'node:http';
import { connect } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/node';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { meta, rulebookText } from '../../api/_db/schema';
import { EmailedSuggestionDocument, GamesDocument } from '../gql/graphql';
import { sentryCapture, type Sent, type SentSpan } from './helpers/sentry';
import { importCollection } from './helpers/importCollection';
import { testDb, type TestDb } from './helpers/testDb';

// What the API sends Sentry (#354), through its real setup (initSentry,
// with a fake transport: helpers/sentry.ts) and its real handler
// (api/_api.ts) over HTTP, as Vercel serves it: the database is a fresh
// one, and only the outside services are fakes (the mailer, Anthropic's
// API behind the real SDK, the owner check). A chat question, a suggestion, an emailed
// link's token, a cookie and the owner's address go in, and none of them
// comes out in any span, log or error event.

// Claude's answer, held well away from the fake below: an error event
// carries the source lines around where it was thrown.
const claude = vi.hoisted(() => ({ answer: 'Roll two dice.' }));

const capture = vi.hoisted(() => ({ current: undefined as ReturnType<typeof sentryCapture> | undefined }));
vi.mock('../../api/_lib/sentry.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/_lib/sentry')>();
  const { sentryCapture } = await import('./helpers/sentry');
  capture.current = sentryCapture();
  return { ...actual, initSentry: () => actual.initSentry({ transport: capture.current!.transport }) };
});

const mail = vi.hoisted(() => ({ sent: [] as Array<{ subject: string; html: string }> }));
vi.mock('../../api/_lib/mail.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/_lib/mail')>()),
  resendMailer: () => ({
    send: async (m: { subject: string; html: string }) => {
      mail.sent.push(m);
    },
  }),
}));

// The owner's session: the owner's with OWNER_COOKIE. A cookie for a
// broken session is looked up as Better Auth would, by its token, in a
// table that isn't there, and the failure reported as api/_auth.ts's
// ownerSessionReader reports one.
const OWNER_COOKIE = 'better-auth.session_token=owner-session-secret';
vi.mock('../../api/_auth.js', async () => ({
  toNodeHandler: (await import('better-auth/node')).toNodeHandler,
  auth: async () => ({ handler: async () => Response.json({ ok: true }) }),
  ownerSessionReader: () => async (headers: Record<string, string | string[] | undefined>) => {
    const cookie = String(headers.cookie ?? '');
    const broken = /session_token=broken\.([^;]+)/.exec(cookie)?.[1];
    if (broken) {
      const [{ database }, { sql }, { reportError }] = await Promise.all([
        import('../../api/_db/client'),
        import('drizzle-orm'),
        import('../../api/_lib/sentry'),
      ]);
      try {
        await (await database()).run(sql`select * from "auth_session_gone" where "token" = ${broken}`);
      } catch (err) {
        await reportError('auth: the session could not be read', err);
      }
      return { owner: false };
    }
    return { owner: cookie.includes('owner-session-secret') };
  },
}));

// Anthropic's API, behind the real SDK (so Sentry's own wrapper traces a
// real stream): it streams an answer as server-sent events, or fails with
// a 500 for a question asking it to, which the chat retries once at once.
vi.mock('@anthropic-ai/sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@anthropic-ai/sdk')>();
  const sse = (events: object[]) =>
    events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  const usage = { input_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1 };
  const fakeFetch = async (_url: unknown, init?: { body?: unknown }) => {
    if (String(init?.body).includes('FAIL')) {
      return new Response(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'Claude is down' } }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    }
    const body = sse([
      {
        type: 'message_start',
        message: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-sonnet-5-6',
          content: [],
          stop_reason: null,
          usage,
        },
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: claude.answer } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_details: null }, usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ]);
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  class Claude extends actual.default {
    constructor(options: ConstructorParameters<typeof actual.default>[0]) {
      super({ ...options, fetch: fakeFetch as never });
    }
  }
  return { ...actual, default: Claude };
});

// What must never reach Sentry.
const QUESTION = 'How many sheep for a city, asked Quentin Questioner?';
const SUGGESTION = { game: 'Zebrafish Zephyr', name: 'Sally Suggester', note: 'a note about Nantucket' };
const TOKEN = ['tok3n', 'SECRET', '0123456789'].join('-');
const OWNER = 'owner.person@example.com';
// What a failing query carries: a session's token, a suggestion's note.
// Joined at run time, as an event carries the source lines around its frames.
const BROKEN_SESSION = ['broken', 'session', 'value', '9f8e7d'].join('-');
const LOST = { game: 'Lost Lighthouse', name: ['Lena', 'Lostnote'].join(' '), note: ['a', 'secret', 'note'].join(' ') };
const SECRETS = [
  BROKEN_SESSION,
  LOST.name,
  LOST.note,
  QUESTION,
  'Quentin',
  SUGGESTION.game,
  SUGGESTION.name,
  'Nantucket',
  TOKEN,
  'owner-session-secret',
  OWNER,
  claude.answer,
];

let db: TestDb;
let server: Server;
let port: number;
let sent: Sent;
/** What the handler had sent Sentry itself, before the test's own flush, after the first request. */
let flushedByHandler: Sent;
/** Each request's handler, for a test to wait on its end, its own flush included. */
const handled: Promise<void>[] = [];

/**
 * One request to the function, as curl would send it: over a bare socket,
 * so none of the test's own tracing (Sentry's fetch and http
 * instrumentation, in this process) reaches it.
 */
function send(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  const { method = 'GET', headers = {}, body = '' } = init;
  const lines = [`${method} ${path} HTTP/1.1`, 'Host: games.example', 'Connection: close'];
  for (const [name, value] of Object.entries({ ...headers, 'content-length': String(Buffer.byteLength(body)) }))
    lines.push(`${name}: ${value}`);
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    const chunks: Buffer[] = [];
    socket.on('data', (chunk: Buffer) => chunks.push(chunk));
    socket.on('error', reject);
    socket.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const split = raw.indexOf('\r\n\r\n');
      const head = raw.slice(0, split);
      let rest = raw.slice(split + 4);
      // A streamed answer comes in chunks, each after its length in hex.
      if (/transfer-encoding: chunked/i.test(head)) {
        let text = '';
        for (;;) {
          const end = rest.indexOf('\r\n');
          const size = parseInt(rest.slice(0, end), 16);
          if (!size) break;
          text += rest.slice(end + 2, end + 2 + size);
          rest = rest.slice(end + 2 + size + 2);
        }
        rest = text;
      }
      resolve({ status: Number(head.split(' ')[1]), text: rest });
    });
    socket.write(`${lines.join('\r\n')}\r\n\r\n${body}`);
  });
}

const post = (body: object, headers: Record<string, string> = {}) =>
  send('/api/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

const ASK = 'subscription Ask($slug: String!, $message: String!) { askRules(slug: $slug, message: $message) }';
const SUGGEST =
  'mutation Suggest($game: String!, $name: String!, $note: String) { suggestGame(game: $game, name: $name, note: $note) { id } }';

const attr = (span: SentSpan, key: string) => span.attributes[key]?.value;
const op = (span: SentSpan) => attr(span, 'sentry.op');
const segmentOf = (spans: SentSpan[], span: SentSpan) =>
  spans.find((s) => s.span_id === attr(span, 'sentry.segment.id'));

beforeAll(async () => {
  db = await testDb();
  await db.db.insert(meta).values({ key: 'environment', value: 'preview' });
  // The chat reads Catan's rules from the database.
  await importCollection(
    db.db,
    (seed.collection as CollectionGame[]).filter((g) => g.id === 'catan'),
  );
  await db.db.insert(rulebookText).values({ key: 'catan', text: '[Page 1]\nBuild a settlement.' });
  vi.stubEnv('VERCEL_ENV', 'preview');
  vi.stubEnv('DEV_DB_PATH', db.path);
  vi.stubEnv('SENTRY_DSN', 'https://key@o1.ingest.sentry.io/1');
  vi.stubEnv('SUGGESTIONS_TO', OWNER);
  vi.stubEnv('APP_URL', 'https://games.example');
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  // The suite expects the lookups to run without BoardGameGeek's key, whatever the shell holds.
  vi.stubEnv('BGG_API_TOKEN', '');
  const { default: handler } = await import('../../api/_api');
  server = createServer((req, res) => void handled.push(handler(req, res)));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  ({ port } = server.address() as { port: number });

  // The instance's first request: the games query, from the probe, over
  // GET with an old emailed link's token in its query string.
  const games = new URLSearchParams({ query: GamesDocument.toString(), operationName: 'Games', token: TOKEN });
  const first = await send(`/api/graphql?${games}`, {
    headers: { 'x-graphql-yoga-csrf': '1', 'x-synthetic': 'probe' },
  });
  expect(first.status).toBe(200);
  await Promise.all(handled);
  flushedByHandler = capture.current!.peek();

  // As the browser's first request carries its start-up trace
  // (src/client/graphql.ts): a trace with its sampling context, and one without.
  const browserTrace = '0af7651916cd43dd8448eb211c80319c';
  await send(`/api/graphql?${games}`, {
    headers: {
      'x-graphql-yoga-csrf': '1',
      'sentry-trace': `${browserTrace}-b7ad6b7169203331`,
      baggage: `sentry-trace_id=${browserTrace},sentry-public_key=browserkey,sentry-environment=preview,sentry-sample_rand=0.25`,
    },
  });

  const suggested = await post({ query: SUGGEST, variables: SUGGESTION }, { cookie: OWNER_COOKIE });
  expect(suggested.text).toContain('"id"');
  const { suggestGame } = (JSON.parse(suggested.text) as { data: { suggestGame: { id: string } } }).data;

  const link = new URLSearchParams({
    query: EmailedSuggestionDocument.toString(),
    operationName: 'EmailedSuggestion',
    variables: JSON.stringify({ id: suggestGame.id }),
    token: TOKEN,
  });
  const opened = await send(`/api/graphql?${link}`, { headers: { 'x-graphql-yoga-csrf': '1', cookie: OWNER_COOKIE } });
  expect(opened.text).toContain(SUGGESTION.game);

  const asked = await post(
    { query: ASK, variables: { slug: 'catan', message: QUESTION } },
    { accept: 'text/event-stream', 'x-synthetic': 'smoke' },
  );
  expect(asked.text).toContain(claude.answer);
  // A failure, so an error event and a logged line go out too.
  const failed = await post(
    { query: ASK, variables: { slug: 'catan', message: `FAIL ${QUESTION}` } },
    { accept: 'text/event-stream', 'x-synthetic': 'smoke' },
  );
  expect(failed.text).toContain('error');

  // A database that fails mid-request: a session read, and a suggestion's insert.
  const session = await post(
    { query: '{ session { admin } }' },
    { cookie: `better-auth.session_token=broken.${BROKEN_SESSION}` },
  );
  expect(session.text).toContain('"admin":false');
  await db.client.execute(
    `CREATE TRIGGER "refuse" BEFORE INSERT ON "suggestions" BEGIN SELECT RAISE(ABORT, 'the database is out of reach'); END`,
  );
  const lost = await post({ query: SUGGEST, variables: LOST });
  expect(lost.text).toContain('errors');
  await db.client.execute('DROP TRIGGER "refuse"');

  const signIn = await send('/api/auth/ok');
  expect(signIn.status).toBe(200);

  const ping = await send('/_vercel/ping');
  expect(ping.status).toBeGreaterThan(0);

  sent = await capture.current!.read();
}, 60_000);

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await Sentry.close();
  db.close();
  vi.unstubAllEnvs();
});

describe("the API's traces", () => {
  it('sent spans, logs and an error event, all under the deployment environment', () => {
    expect(sent.spans.length).toBeGreaterThan(10);
    // Claude's failure, the lookup the emailed link's page asked for without
    // BGG_API_TOKEN, the session that couldn't be read and the suggestion
    // that couldn't be stored.
    expect(sent.events).toHaveLength(4);
    expect(sent.logs.length).toBeGreaterThan(0);
    expect(new Set(sent.spans.map((s) => attr(s, 'sentry.environment')))).toEqual(new Set(['preview']));
    expect(sent.events[0].environment).toBe('preview');
  });

  it('never carry a chat question, a suggestion, a token, a cookie, an answer or an address', () => {
    for (const secret of SECRETS) expect(sent.raw, secret).not.toContain(secret);
    // The mail itself still went out, through the fake.
    expect(mail.sent.map((m) => m.html).join('')).toContain(SUGGESTION.name);
  });

  it('collect no bodies, cookies, user or query strings, and only the listed headers, by their exact names', () => {
    const requestHeaders = ['accept', 'content-type', 'content-length', 'user-agent', 'x-synthetic'];
    const responseHeaders = ['content-type', 'content-length', 'cache-control', 'server-timing'];
    const server = sent.spans.filter((s) => op(s) === 'http.server');
    expect(server.length).toBe(9);
    const seen = new Set<string>();
    for (const span of server) {
      expect(attr(span, 'url.query')).toBeUndefined();
      expect(String(attr(span, 'url.full'))).not.toContain('?');
      for (const key of Object.keys(span.attributes)) {
        const [, direction, name] = /^http\.(request|response)\.header\.(.+)$/.exec(key) ?? [];
        if (!name) continue;
        seen.add(name);
        expect(direction === 'request' ? requestHeaders : responseHeaders, key).toContain(name);
      }
    }
    // The client sends accept-language and accept-encoding too, which `accept` would let in by substring.
    expect(seen).toContain('accept');
    for (const event of sent.events as Array<{ request?: Record<string, unknown>; user?: object }>) {
      expect(event.request?.cookies).toBeUndefined();
      expect(event.request?.data).toBeUndefined();
      expect(event.request?.query_string).toBeUndefined();
      for (const name of Object.keys((event.request?.headers ?? {}) as object)) expect(requestHeaders).toContain(name);
      expect(event.user).toBeUndefined();
    }
  });

  it("send a failed query by its SQL alone: a session's token or a suggestion's note never goes", () => {
    const failed = (sent.events as Array<{ exception?: { values?: Array<{ value?: string }> } }>)
      .flatMap((event) => event.exception?.values ?? [])
      .map((value) => value.value ?? '')
      .filter((value) => value.startsWith('Failed query:'));
    expect(failed).toEqual(
      expect.arrayContaining([
        'Failed query: select * from "auth_session_gone" where "token" = ?',
        expect.stringMatching(/^Failed query: insert into "suggestions"/),
      ]),
    );
    expect(sent.raw).not.toContain(BROKEN_SESSION);
    expect(sent.raw).not.toContain(LOST.note);
  });

  it("has each request's own server span sent by the handler's flush, not left to the SDK's timer", () => {
    expect(flushedByHandler.spans.filter((s) => op(s) === 'http.server')).toHaveLength(1);
  });

  it("carry the browser's start-up trace on, with the sampling context it came with", () => {
    const trace = sent.traces.find((t) => t.trace_id === '0af7651916cd43dd8448eb211c80319c');
    expect(trace).toMatchObject({ public_key: 'browserkey', environment: 'preview', sample_rand: '0.25' });
    const server = sent.spans.find((s) => op(s) === 'http.server' && s.trace_id === '0af7651916cd43dd8448eb211c80319c');
    expect(server?.parent_span_id).toBe('b7ad6b7169203331');
  });

  it("time each phase and each outside call as a span of the request's trace", () => {
    const phases = new Set(sent.spans.filter((s) => op(s) === 'phase').map((s) => s.name));
    for (const name of [
      'deps',
      'db-open',
      'db.check',
      'auth.session',
      'auth.load',
      'limit.suggestions',
      'mail.send',
      'limit.chat',
      'limit.chat-global',
      'rules.text',
      'spend.check',
      'claude.load',
      'claude',
      'bgg.spelling',
      'bgg.lookup',
      'auth-init',
      'auth.route',
    ]) {
      expect(phases, name).toContain(name);
    }
    for (const span of sent.spans.filter((s) => op(s) === 'phase')) {
      expect(span.parent_span_id).toBeDefined();
      expect(op(segmentOf(sent.spans, span)!)).toBe('http.server');
    }
    // Claude's own span, with its model and none of what it was asked or answered.
    const claudeSpans = sent.spans.filter((s) => String(op(s)).startsWith('gen_ai.'));
    expect(claudeSpans.length).toBeGreaterThan(0);
    for (const span of claudeSpans) {
      expect(Object.keys(span.attributes).filter((key) => /messages|instructions|response\.text/.test(key))).toEqual(
        [],
      );
    }
  });

  it('send each database query by its SQL, with placeholders and no values', () => {
    const queries = sent.spans.filter((s) => op(s) === 'db.query');
    expect(queries.length).toBeGreaterThan(3);
    const insert = queries.find((s) => /^insert into "suggestions"/i.test(s.name));
    expect(insert?.name).toContain('?');
    for (const span of queries) {
      expect(attr(span, 'db.query.text')).toBe(span.name);
      expect(Object.keys(span.attributes).filter((key) => !key.startsWith('sentry.') && key !== 'synthetic')).toEqual([
        'db.system.name',
        'db.query.text',
      ]);
    }
  });

  it('send each field by its path and Type.field alone', () => {
    const fields = sent.spans.filter((s) => op(s) === 'graphql.field');
    expect(fields.map((s) => s.name)).toEqual(expect.arrayContaining(['Query.games', 'Query.emailedSuggestion']));
    for (const span of fields) {
      expect(span.name).toMatch(/^[A-Za-z]+\.[A-Za-z]+$/);
      expect(Object.keys(span.attributes).filter((key) => !key.startsWith('sentry.') && key !== 'synthetic')).toEqual([
        'graphql.field.path',
      ]);
    }
  });

  it("mark the instance's first request with its module load time", () => {
    const cold = sent.spans.filter((s) => attr(s, 'instance.loaded_ms') !== undefined);
    expect(cold).toHaveLength(1);
    expect(op(cold[0])).toBe('http.server');
    expect(attr(cold[0], 'url.path')).toBe('/api/graphql');
    expect(attr(cold[0], 'http.request.method')).toBe('GET');
  });

  it('never trace Vercel’s health check', () => {
    expect(sent.spans.filter((s) => String(attr(s, 'url.path')).startsWith('/_vercel'))).toEqual([]);
    // One server span for each request but the ping, and every span under one of them.
    const server = sent.spans.filter((s) => op(s) === 'http.server');
    expect(server.map((s) => attr(s, 'http.request.method'))).toEqual([
      'GET',
      'GET',
      'POST',
      'GET',
      'POST',
      'POST',
      'POST',
      'POST',
      'GET',
    ]);
    for (const span of sent.spans) expect(op(segmentOf(sent.spans, span)!)).toBe('http.server');
  });

  it('tag a synthetic request by its x-synthetic header, and only that request', () => {
    const tagged = sent.spans.filter((s) => attr(s, 'synthetic') !== undefined);
    const bySegment = new Map(tagged.map((s) => [attr(s, 'sentry.segment.id'), attr(s, 'synthetic')]));
    expect(new Set(bySegment.values())).toEqual(new Set(['probe', 'smoke']));
    expect(bySegment.size).toBe(3);
    const untagged = sent.spans.filter((s) => op(s) === 'http.server' && attr(s, 'synthetic') === undefined);
    expect(untagged.length).toBe(6);
    const tags = (sent.events as Array<{ tags?: Record<string, string>; exception?: unknown }>).map((event) => [
      JSON.stringify(event.exception).includes('Claude is down'),
      event.tags?.synthetic,
    ]);
    expect(tags).toEqual(
      expect.arrayContaining([
        [true, 'smoke'],
        [false, undefined],
      ]),
    );
  });
});
