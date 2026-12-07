// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import * as Sentry from '@sentry/node';
import { DrizzleQueryError } from 'drizzle-orm';
import { initSentry, reportError } from '../../api/_lib/sentry';
import { sentryCapture } from './helpers/sentry';

// What reaches Sentry from the API's error path and console lines, through
// its real setup (initSentry) with a fake transport: an address, a token,
// plain or URL-encoded, and a failed query's values never arrive, whether
// in an event, a log's message or an error logged as one of its values.

const capture = sentryCapture();
let consoleError: MockInstance<typeof console.error>;

beforeAll(() => {
  vi.stubEnv('SENTRY_DSN', 'https://key@o1.ingest.sentry.io/1');
  initSentry({ transport: capture.transport });
});

afterAll(async () => {
  await Sentry.close();
  vi.unstubAllEnvs();
});

beforeEach(() => {
  capture.clear();
});

// Joined at run time: an event carries the source lines around each frame,
// and these must reach Sentry only if a scrub fails.
const secret = (...parts: string[]) => parts.join('-');
const ADDRESS = `${secret('someone', 'private')}@example.com`;
const TOKEN = secret('tok', 'secret', '0123456789');
const NOTE = secret('a note about', 'Nantucket');
const SESSION = secret('session', 'token', 'abcdef');
const IP = ['203', '0', '113', '7'].join('.');

/** A failed query as drizzle throws one: its SQL, then its values in the message. */
const failedQuery = () =>
  new DrizzleQueryError(
    'select "id" from "session" where "session"."token" = ?; insert into "suggestions" values (?, ?)',
    [SESSION, NOTE, IP],
    new Error('fetch failed: the database took too long'),
  );

describe("the API's reports", () => {
  it("keep an address and a token out of a logged error's message and stack", async () => {
    consoleError = vi.spyOn(console, 'error');
    console.error('lookup failed:', new Error(`${ADDRESS} asked /approve?token=${TOKEN}`));
    consoleError.mockRestore();
    const { logs, raw } = await capture.read();
    expect(logs).toHaveLength(1);
    expect(raw).not.toContain(ADDRESS);
    expect(raw).not.toContain(TOKEN);
  });

  it('send only console warnings and errors as logs', async () => {
    const spies = (['log', 'info', 'debug', 'warn'] as const).map((level) => vi.spyOn(console, level));
    console.log('plain log');
    console.info('plain info');
    console.debug('plain debug');
    console.warn('a warning');
    for (const spy of spies) spy.mockRestore();
    const { logs } = await capture.read();
    expect(logs.map((l) => [l.level, l.body])).toEqual([['warn', 'a warning']]);
  });

  it('keep a URL-encoded token out, as it travels inside a callbackURL', async () => {
    const warn = vi.spyOn(console, 'warn');
    const callback = encodeURIComponent(`/approve?id=sug-1&token=${TOKEN}`);
    console.warn(`auth: redirecting to /sign-in?callbackURL=${callback}`);
    console.warn(`auth: twice over ${encodeURIComponent(`/sign-in?callbackURL=${callback}`)}`);
    warn.mockRestore();
    const { logs, raw } = await capture.read();
    expect(logs).toHaveLength(2);
    expect(raw).not.toContain(TOKEN);
  });

  it('report a failed query by its SQL alone, never its values, in the event and the log', async () => {
    const silent = vi.spyOn(console, 'error');
    await reportError('suggestions api error:', failedQuery());
    silent.mockRestore();
    const { events, logs, raw } = await capture.read();
    expect(events).toHaveLength(1);
    expect(logs).toHaveLength(1);
    const values = (events[0].exception as { values: Array<{ type: string; value: string }> }).values;
    expect(values.map((v) => v.value)).toEqual(
      expect.arrayContaining([
        'Failed query: select "id" from "session" where "session"."token" = ?; insert into "suggestions" values (?, ?)',
        'fetch failed: the database took too long',
      ]),
    );
    for (const secret of [SESSION, NOTE, IP]) expect(raw).not.toContain(secret);
  });

  it('drop a failed query’s values from an error captured anywhere else, and from what is logged of it', async () => {
    const silent = vi.spyOn(console, 'error');
    Sentry.captureException(failedQuery());
    console.error('limiter fault:', failedQuery());
    silent.mockRestore();
    const { events, logs, raw } = await capture.read();
    expect(events).toHaveLength(1);
    expect(logs).toHaveLength(1);
    for (const secret of [SESSION, NOTE, IP]) expect(raw).not.toContain(secret);
    expect(raw).toContain('params: [Filtered]');
  });
});
