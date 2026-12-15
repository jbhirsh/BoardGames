import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BrowserOptions } from '@sentry/react';

// The browser's Sentry setup (src/instrument.ts) on the real SDK, with only
// its transport a fake, after the page's start-up trace
// (src/client/graphql.ts): the page load continues that trace, with a full
// sampling context, under the route the visit began on, and an emailed
// link's token logged in an error never arrives.

const bodies = vi.hoisted(() => [] as string[]);
vi.mock('@sentry/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@sentry/react')>();
  const transport: BrowserOptions['transport'] = (options) =>
    actual.createTransport(options, async ({ body }) => {
      bodies.push(typeof body === 'string' ? body : new TextDecoder().decode(body));
      return { statusCode: 200 };
    });
  return { ...actual, init: (options: BrowserOptions) => actual.init({ ...options, transport }) };
});

// Built at run time: an event carries the source lines around each frame.
const TOKEN = ['tok', 'secret', '42'].join('-');

/** Each envelope's header and items, by type. */
const envelopes = () =>
  bodies.map((body) => {
    const [header, ...lines] = body.split('\n').filter(Boolean);
    const items: Array<{ type: string; payload: { items?: Array<Record<string, unknown>> } }> = [];
    for (let i = 0; i + 1 < lines.length; i += 2) {
      items.push({ type: (JSON.parse(lines[i]) as { type: string }).type, payload: JSON.parse(lines[i + 1]) as never });
    }
    return { header: JSON.parse(header) as { trace?: Record<string, string> }, items };
  });

let Sentry: typeof import('@sentry/react');
let metaTrace: string;

beforeAll(async () => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://publickey@o1.ingest.sentry.io/1');
  window.history.replaceState(null, '', '/rules/catan');
  await import('../client/graphql');
  metaTrace = document.head.querySelector<HTMLMetaElement>('meta[name="sentry-trace"]')!.content;
  // The visitor moves on before Sentry's SDK comes in, after the first paint.
  window.history.replaceState(null, '', '/');
  await import('../instrument');
  Sentry = await import('@sentry/react');
});

afterAll(async () => {
  await Sentry.close();
  vi.unstubAllEnvs();
});

describe('the browser on the real SDK', () => {
  it("continues the page's start-up trace, with its sampling context, named by the route the visit began on", async () => {
    const pageLoad = Sentry.getActiveSpan();
    expect(pageLoad).toBeDefined();
    Sentry.getRootSpan(pageLoad!).end();
    await Sentry.flush(5000);
    const sent = envelopes().filter(({ items }) => items.some((item) => item.type === 'span'));
    const spans = sent.flatMap(({ items }) => items.flatMap((item) => item.payload.items ?? []));
    const segment = spans.find((span) => span.is_segment === true)!;
    expect(segment.name).toBe('/rules/:slug/:part?');
    expect(segment.trace_id).toBe(metaTrace.split('-')[0]);
    expect(segment.parent_span_id).toBe(metaTrace.split('-')[1]);
    const trace = sent.find(({ header }) => header.trace?.trace_id === segment.trace_id)?.header.trace;
    expect(trace).toMatchObject({ trace_id: segment.trace_id, public_key: 'publickey' });
    expect(trace?.sample_rand).toEqual(expect.any(String));
  });

  it("keeps an emailed link's token out of an error logged with console.error, plain or encoded", async () => {
    bodies.splice(0);
    console.error('failed:', new Error(`at /approve?id=1&token=${TOKEN}`));
    console.error('failed:', { callbackURL: encodeURIComponent(`/deny?id=1&token=${TOKEN}`) });
    await Sentry.flush(5000);
    const logs = envelopes().flatMap(({ items }) => items.filter((item) => item.type === 'log'));
    expect(logs.length).toBeGreaterThan(0);
    expect(bodies.join('\n')).not.toContain(TOKEN);
  });

  it("sends a reported message as an event with the message as its title, not an '<anonymous>' exception", async () => {
    bodies.splice(0);
    const { captureMessage } = await import('../instrument');
    captureMessage('API call failed: Games 500', {
      level: 'warning',
      tags: { operation: 'Games' },
      fingerprint: ['api-call', 'Games'],
    });
    await Sentry.flush(5000);
    const event = envelopes()
      .flatMap(({ items }) => items.filter((item) => item.type === 'event'))
      .map((item) => item.payload as unknown as Record<string, unknown>)[0];
    expect(event).toMatchObject({
      message: 'API call failed: Games 500',
      level: 'warning',
      tags: { operation: 'Games' },
      fingerprint: ['api-call', 'Games'],
    });
    expect(event.exception).toBeUndefined();
  });
});
