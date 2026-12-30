import { describe, it, expect, vi, afterEach } from 'vitest';
import { urlOf } from './helpers/urlOf';
import { errorCode, openStream, query, readEvents, request } from '../client/graphql';
import {
  AskRulesDocument,
  EmailedSuggestionDocument,
  GamesDocument,
  SessionDocument,
  VoteDocument,
} from '../gql/graphql';

const json = (body: unknown, status = 200) => Response.json(body, { status });

describe('query', () => {
  afterEach(() => vi.restoreAllMocks());

  it("GETs the document, its name and its variables in the query string, with Yoga's CSRF header", async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: { games: { wishlist: [], bgg: [] } } }));
    expect(await query(GamesDocument, {})).toEqual({ ok: true, data: { games: { wishlist: [], bgg: [] } } });
    const [url, init] = spy.mock.calls[0];
    const params = new URL(urlOf(url), 'https://x.example').searchParams;
    expect(urlOf(url).startsWith('/api/graphql?')).toBe(true);
    expect(params.get('operationName')).toBe('Games');
    expect(params.get('query')).toBe(GamesDocument.toString());
    expect(params.has('variables')).toBe(false);
    expect(init).toEqual({ headers: { 'x-graphql-yoga-csrf': '1' } });
    await query(EmailedSuggestionDocument, { id: 'sug-1' });
    expect(new URL(urlOf(spy.mock.calls[1][0]), 'https://x.example').searchParams.get('variables')).toBe(
      '{"id":"sug-1"}',
    );
  });

  it("asks for the network's answer when fresh, past the service worker's saved copy", async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: { games: { wishlist: [], bgg: [] } } }));
    await query(GamesDocument, {}, undefined, { fresh: true });
    expect(spy.mock.calls[0][1]).toEqual({ headers: { 'x-graphql-yoga-csrf': '1' }, cache: 'reload' });
  });

  it('answers a failure with a message, never throwing', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    expect(await query(GamesDocument, {})).toEqual({
      ok: false,
      error: 'Something went wrong. Try again in a minute.',
    });
  });
});

describe('query and request, in the details', () => {
  afterEach(() => vi.restoreAllMocks());

  it('passes the abort signal along on a GET too, and none when it has none', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: { session: { admin: false } } }));
    const controller = new AbortController();
    await query(SessionDocument, {}, controller.signal);
    expect(spy.mock.calls[0][1]?.signal).toBe(controller.signal);
    await query(SessionDocument, {});
    expect(spy.mock.calls[1][1]).not.toHaveProperty('signal');
  });

  /** A document as codegen writes one, from its text. */
  const doc = (text: string) => ({ toString: () => text }) as never;

  it('names the operation by the first word after query, mutation or subscription, however spaced', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: {} }));
    await request(doc('query   Spaced { x }'), {});
    await request(doc('mutation\nLine { x }'), {});
    await request(doc('{ x }'), {});
    const names = spy.mock.calls.map(
      ([, init]) => (JSON.parse(init?.body as string) as { operationName?: string }).operationName,
    );
    expect(names).toEqual(['Spaced', 'Line', undefined]);
    await query(doc('{ x }'), {});
    expect(new URL(urlOf(spy.mock.calls[3][0]), 'https://x.example').searchParams.get('operationName')).toBe('');
  });

  it('takes only strings for a message, a code and a status, and only objects for errors', async () => {
    const generic = 'Something went wrong. Try again in a minute.';
    const spy = vi.spyOn(globalThis, 'fetch');
    spy.mockResolvedValueOnce(json({ errors: [{ message: 42, extensions: { code: 7, status: { no: true } } }] }, 400));
    expect(await request(SessionDocument, {})).toStrictEqual({
      ok: false,
      error: generic,
      code: undefined,
      status: undefined,
    });
    spy.mockResolvedValueOnce(json({ errors: ['junk', null, { message: 'the real one' }] }, 400));
    expect(await request(SessionDocument, {})).toStrictEqual({
      ok: false,
      error: 'the real one',
      code: undefined,
      status: undefined,
    });
  });
});

describe('request', () => {
  afterEach(() => vi.restoreAllMocks());

  it('POSTs the document as JSON with its name and variables, and answers its data', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: { vote: { count: 3 } } }));
    expect(await request(VoteDocument, { itemId: 'azul', anonId: 'anon-1234567', vote: 1 })).toEqual({
      ok: true,
      data: { vote: { count: 3 } },
    });
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('/api/graphql');
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(init).not.toHaveProperty('signal');
    const body: unknown = JSON.parse(init?.body as string);
    expect(body).toEqual({
      query: VoteDocument.toString(),
      operationName: 'Vote',
      variables: { itemId: 'azul', anonId: 'anon-1234567', vote: 1 },
    });
  });

  it("answers the API's first error, with its code and a decision's status", async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(
        {
          errors: [
            { message: 'Azul was already approved', extensions: { code: 'ALREADY_DECIDED', status: 'approved' } },
            { message: 'second' },
          ],
        },
        409,
      ),
    );
    expect(await request(SessionDocument, {})).toEqual({
      ok: false,
      error: 'Azul was already approved',
      code: 'ALREADY_DECIDED',
      status: 'approved',
    });
  });

  it('words anything else generically: a 500 page, an error without a message, no data, a lost network', async () => {
    const generic = { ok: false, error: 'Something went wrong. Try again in a minute.' };
    const spy = vi.spyOn(globalThis, 'fetch');
    spy.mockResolvedValueOnce(new Response('<h1>500</h1>', { status: 500 }));
    expect(await request(SessionDocument, {})).toEqual(generic);
    spy.mockResolvedValueOnce(json({ errors: [{ extensions: 'odd' }, 'junk'] }, 400));
    expect(await request(SessionDocument, {})).toEqual({ ...generic, code: undefined, status: undefined });
    spy.mockResolvedValueOnce(json({ data: null }));
    expect(await request(SessionDocument, {})).toEqual(generic);
    spy.mockResolvedValueOnce(json('nope'));
    expect(await request(SessionDocument, {})).toEqual(generic);
    spy.mockResolvedValueOnce(json({ data: { session: { admin: true } } }, 502));
    expect(await request(SessionDocument, {})).toEqual(generic);
    spy.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await request(SessionDocument, {})).toEqual(generic);
  });

  it('passes the abort signal along', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: { session: { admin: false } } }));
    const controller = new AbortController();
    await request(SessionDocument, {}, controller.signal);
    expect(spy.mock.calls[0][1]?.signal).toBe(controller.signal);
  });
});

describe('subscriptions over server-sent events', () => {
  afterEach(() => vi.restoreAllMocks());

  /** A reader handing over `parts` one read at a time. */
  const reader = (...parts: string[]) => new Response(parts.join('')).body!.getReader();
  const event = (data: unknown) => `event: next\ndata: ${JSON.stringify(data)}\n\n`;

  it('asks for an event stream with the same JSON POST', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(''));
    const controller = new AbortController();
    await openStream(AskRulesDocument, { slug: 'catan', message: 'hi' }, controller.signal);
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('/api/graphql');
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      signal: controller.signal,
    });
    expect(JSON.parse(init?.body as string)).toMatchObject({ operationName: 'AskRules', variables: { slug: 'catan' } });
  });

  it('reads each next event as an answer until complete, skipping comments and other events', async () => {
    const answers = [];
    for await (const answer of readEvents(
      reader(
        ':\n\n',
        event({ data: { askRules: 'a' } }),
        'event: ping\ndata: x\n\n',
        'event: next\ndata: {"data":\ndata: {"askRules":"b"}}\n\n',
        'event: complete\ndata:\n\n',
        event({ data: { askRules: 'never' } }),
      ),
    )) {
      answers.push(answer);
    }
    expect(answers).toEqual([
      { data: { askRules: 'a' }, errors: [] },
      { data: { askRules: 'b' }, errors: [] },
    ]);
  });

  it('reads a stream that ends without complete, the last event included', async () => {
    const answers = [];
    const text =
      event({ data: { askRules: 'a' } }) + event({ errors: [{ message: 'late', extensions: { code: 'X' } }] });
    for await (const answer of readEvents(reader(text.slice(0, -2)))) answers.push(answer);
    expect(answers).toEqual([
      { data: { askRules: 'a' }, errors: [] },
      { data: null, errors: [{ message: 'late', code: 'X', status: undefined }] },
    ]);
  });

  it('reads an answer that is not an object as an empty one', async () => {
    for (const data of ['null', '"text"', '7']) {
      const answers = [];
      for await (const answer of readEvents(reader(`event: next\ndata: ${data}\n\n`))) answers.push(answer);
      expect(answers, data).toStrictEqual([{ data: null, errors: [] }]);
    }
  });

  it('ignores a comment line inside an event, and keeps a space that is part of the data', async () => {
    const answers = [];
    const text = 'event: next\n: a comment\ndata:{"data":{"askRules":"two  words"}}\n\n';
    for await (const answer of readEvents(reader(text))) answers.push(answer);
    expect(answers).toEqual([{ data: { askRules: 'two  words' }, errors: [] }]);
  });

  it('hands over each answer as its event arrives, and waits for the rest of a split one', async () => {
    const encoder = new TextEncoder();
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (stream = c) });
    const answers = readEvents<{ askRules: string }>(body.getReader());
    // One whole event, and half of the next.
    stream.enqueue(encoder.encode(event({ data: { askRules: 'a' } }) + 'event: next\ndata: {"data":'));
    expect(await answers.next()).toEqual({ done: false, value: { data: { askRules: 'a' }, errors: [] } });
    const second = answers.next();
    stream.enqueue(encoder.encode('{"askRules":"b"}}\n\n'));
    expect(await second).toEqual({ done: false, value: { data: { askRules: 'b' }, errors: [] } });
    stream.close();
    expect(await answers.next()).toEqual({ done: true, value: undefined });
  });

  it('joins a character split between two reads', async () => {
    const bytes = new TextEncoder().encode(event({ data: { askRules: 'café' } }));
    const at = bytes.indexOf(0xc3) + 1;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, at));
        c.enqueue(bytes.slice(at));
        c.close();
      },
    });
    const answers = [];
    for await (const answer of readEvents(body.getReader())) answers.push(answer);
    expect(answers).toEqual([{ data: { askRules: 'café' }, errors: [] }]);
  });

  it("finds a refusal's code in an event stream or a JSON answer, and nothing in anything else", async () => {
    expect(
      await errorCode(new Response(event({ errors: [{ message: 'x', extensions: { code: 'DAILY_LIMIT' } }] }))),
    ).toBe('DAILY_LIMIT');
    expect(await errorCode(Response.json({ errors: [{ message: 'x', extensions: { code: 'RATE_LIMITED' } }] }))).toBe(
      'RATE_LIMITED',
    );
    expect(await errorCode(new Response('<h1>502</h1>'))).toBeUndefined();
    expect(await errorCode(Response.json({ errors: [] }))).toBeUndefined();
  });
});

describe("the page's start-up trace", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    document.head.querySelectorAll('meta[name="sentry-trace"], meta[name="baggage"]').forEach((meta) => meta.remove());
  });

  /** A fresh copy of the client, as a page starting with or without Sentry's DSN would load it. */
  const load = async (dsn: string) => {
    vi.stubEnv('VITE_SENTRY_DSN', dsn);
    vi.resetModules();
    return import('../client/graphql');
  };
  const metaTrace = () => document.head.querySelector<HTMLMetaElement>('meta[name="sentry-trace"]')?.content;
  const sentHeaders = (init: RequestInit | undefined) => (init?.headers ?? {}) as Record<string, string>;

  it("puts a fresh trace in the page, which the first games request carries, until Sentry's SDK takes over", async () => {
    const client = await load('https://key@o1.ingest.sentry.io/1');
    const trace = metaTrace();
    // A trace id and a span id, and no sampling decision: each side samples by its own rate.
    expect(trace).toMatch(/^[0-9a-f]{32}-[0-9a-f]{16}$/);
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(json({ data: null })));
    await client.query(GamesDocument, {});
    const [traceId] = sentHeaders(spy.mock.calls[0][1])['sentry-trace'].split('-');
    expect(traceId).toBe(trace!.split('-')[0]);
    expect(sentHeaders(spy.mock.calls[0][1])['sentry-trace']).toBe(trace);
    // Sampling context, so neither freezes an empty one: trace, DSN key and
    // sample number.
    const baggage = document.head.querySelector<HTMLMetaElement>('meta[name="baggage"]')?.content;
    expect(sentHeaders(spy.mock.calls[0][1]).baggage).toBe(baggage);
    const context: Record<string, string> = Object.fromEntries(
      baggage!.split(',').map((entry): [string, string] => [entry.split('=')[0], entry.split('=')[1]]),
    );
    expect(Object.keys(context)).toEqual(['sentry-trace_id', 'sentry-public_key', 'sentry-sample_rand']);
    expect(context['sentry-trace_id']).toBe(traceId);
    expect(context['sentry-public_key']).toBe('key');
    expect(Number(context['sentry-sample_rand'])).toBeGreaterThanOrEqual(0);
    expect(Number(context['sentry-sample_rand'])).toBeLessThan(1);
    await client.request(SessionDocument, {});
    expect(sentHeaders(spy.mock.calls[1][1])['sentry-trace']).toBe(trace);
    await client.openStream(AskRulesDocument, { slug: 'catan', message: 'q' }, new AbortController().signal);
    expect(sentHeaders(spy.mock.calls[2][1])['sentry-trace']).toBe(trace);

    client.endStartupTrace();
    await client.query(GamesDocument, {});
    expect(sentHeaders(spy.mock.calls[3][1])).toEqual({ 'x-graphql-yoga-csrf': '1' });
  });

  it('names the environment in the baggage when the build has one', async () => {
    vi.stubGlobal('__VERCEL_ENV__', 'preview');
    await load('https://key@o1.ingest.sentry.io/1');
    const baggage = document.head.querySelector<HTMLMetaElement>('meta[name="baggage"]')?.content;
    expect(baggage!.split(',').map((entry) => entry.split('=')[0])).toEqual([
      'sentry-trace_id',
      'sentry-public_key',
      'sentry-environment',
      'sentry-sample_rand',
    ]);
    expect(baggage).toContain('sentry-environment=preview,');
  });

  it('begins a different trace on each page', async () => {
    await load('https://key@o1.ingest.sentry.io/1');
    const first = metaTrace();
    document.head.querySelectorAll('meta[name="sentry-trace"]').forEach((meta) => meta.remove());
    await load('https://key@o1.ingest.sentry.io/1');
    expect(metaTrace()).not.toBe(first);
  });

  it.each(['', 'not a url'])('begins none without a valid DSN (%j), as nothing would continue it', async (dsn) => {
    const client = await load(dsn);
    expect(metaTrace()).toBeUndefined();
    expect(document.head.querySelector('meta[name="baggage"]')).toBeNull();
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(json({ data: null })));
    await client.query(GamesDocument, {});
    expect(sentHeaders(spy.mock.calls[0][1])).toEqual({ 'x-graphql-yoga-csrf': '1' });
  });
});

describe('the start-up path', () => {
  it('is the path the page began on, whatever it navigates to after', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://key@o1.ingest.sentry.io/1');
    window.history.replaceState(null, '', '/rules/catan');
    vi.resetModules();
    const client = await import('../client/graphql');
    vi.unstubAllEnvs();
    document.head.querySelectorAll('meta[name="sentry-trace"], meta[name="baggage"]').forEach((meta) => meta.remove());
    window.history.replaceState(null, '', '/');
    expect(client.startupPath).toBe('/rules/catan');
  });
});
