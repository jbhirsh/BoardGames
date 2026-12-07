// @vitest-environment node
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/node';
import { initSentry } from '../../api/_lib/sentry';
import { FIELD_SPAN_MS, phase, phaseSync, timeField, timeRequest } from '../../api/_lib/timing';
import { sentryCapture, type SentSpan } from './helpers/sentry';

// The spans api/_lib/timing.ts opens beside each Server-Timing entry
// (#354), through the API's real Sentry setup with a fake transport: each
// phase, each root field, any other field only for a call of at least
// FIELD_SPAN_MS, and none outside a traced request. A field's span carries
// its Type.field and path, nothing else of its own.

const capture = sentryCapture();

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
  vi.restoreAllMocks();
});

const op = (span: SentSpan) => span.attributes['sentry.op']?.value;
/** A span's own attributes, not the ones Sentry adds to every span. */
const own = (span: SentSpan) =>
  Object.fromEntries(
    Object.entries(span.attributes)
      .filter(([key]) => !key.startsWith('sentry.'))
      .map(([key, { value }]) => [key, value]),
  );

/** Runs `work` as one traced request, as the http integration's server span would hold it. */
const request = <T>(work: () => Promise<T>) =>
  Sentry.startSpan({ name: 'GET /api/graphql', op: 'http.server' }, () => timeRequest(work));

/** A clock the test moves: performance.now() answers `clock.now`, on the real clock's scale. */
function stepClock() {
  const clock = { now: performance.now() };
  vi.spyOn(performance, 'now').mockImplementation(() => clock.now);
  return clock;
}

describe('the spans beside Server-Timing', () => {
  it('opens one span for each phase, under the request, by its name alone', async () => {
    await request(async () => {
      await phase('outer', async () => {
        await phase('inner', async () => 'done');
      });
      phaseSync('sync', () => 1);
    });
    const { spans } = await capture.read();
    const server = spans.find((s) => op(s) === 'http.server')!;
    const phases = spans.filter((s) => op(s) === 'phase');
    expect(phases.map((s) => s.name).sort()).toEqual(['inner', 'outer', 'sync']);
    const outer = phases.find((s) => s.name === 'outer')!;
    expect(phases.find((s) => s.name === 'inner')!.parent_span_id).toBe(outer.span_id);
    expect(outer.parent_span_id).toBe(server.span_id);
    for (const span of phases) expect(own(span)).toEqual({});
  });

  it('opens a span for every root field, and for any other only for a call of at least 1 ms', async () => {
    const clock = stepClock();
    const took = (ms: number) => () => {
      clock.now += ms;
      return 'x';
    };
    await request(async () => {
      timeField('Query.games', 'games', took(0.1));
      await timeField('Query.session', 'session', async () => took(0.2)());
      for (const i of [0, 1, 2]) timeField('Game.votes', `games.wishlist.${i}.votes`, took(0.5));
      timeField('Game.bgg', 'games.wishlist.3.bgg', took(FIELD_SPAN_MS));
      await timeField('Game.slow', 'games.wishlist.4.slow', async () => took(2.5)());
    });
    const { spans } = await capture.read();
    const fields = spans.filter((s) => op(s) === 'graphql.field');
    expect(fields.map((s) => [s.name, own(s)]).sort()).toEqual([
      ['Game.bgg', { 'graphql.field.path': 'games.wishlist.bgg' }],
      ['Game.slow', { 'graphql.field.path': 'games.wishlist.slow' }],
      ['Query.games', { 'graphql.field.path': 'games' }],
      ['Query.session', { 'graphql.field.path': 'session' }],
    ]);
    // A span made once its call has ended still covers the call's own time.
    const slow = fields.find((s) => s.name === 'Game.slow') as SentSpan & {
      start_timestamp: number;
      end_timestamp: number;
    };
    expect((slow.end_timestamp - slow.start_timestamp) * 1000).toBeCloseTo(2.5, 1);
  });

  it("passes a field's result and error through as they were, sync results staying sync", async () => {
    await request(async () => {
      expect(timeField('Query.hello', 'hello', () => 'hi')).toBe('hi');
      expect(() =>
        timeField('Query.broken', 'broken', () => {
          throw new Error('no');
        }),
      ).toThrow('no');
      await expect(timeField('Query.later', 'later', () => Promise.reject(new Error('later')))).rejects.toThrow(
        'later',
      );
    });
    const { spans } = await capture.read();
    expect(
      spans
        .filter((s) => op(s) === 'graphql.field')
        .map((s) => s.name)
        .sort(),
    ).toEqual(['Query.broken', 'Query.hello', 'Query.later']);
  });

  it('opens no span outside a traced request, and none outside any request', async () => {
    await timeRequest(async () => {
      await phase('alone', async () => 1);
      timeField('Query.games', 'games', () => 1);
    });
    await phase('nowhere', async () => 1);
    expect((await capture.read()).spans).toEqual([]);
  });

  it("marks only the instance's first request with its load time, as instance.loaded_ms", async () => {
    vi.resetModules();
    const fresh = await import('../../api/_lib/timing');
    fresh.markLoaded(1234.5);
    const run = () =>
      Sentry.startSpan({ name: 'GET /api/graphql', op: 'http.server' }, () => fresh.timeRequest(async () => {}));
    await run();
    await run();
    const server = (await capture.read()).spans.filter((s) => op(s) === 'http.server');
    expect(server.map((s) => s.attributes['instance.loaded_ms']?.value)).toEqual([1234.5, undefined]);
  });

  it('marks no load time on a cold request that was never told when loading ended', async () => {
    vi.resetModules();
    const fresh = await import('../../api/_lib/timing');
    await Sentry.startSpan({ name: 'GET /api/graphql', op: 'http.server' }, () => fresh.timeRequest(async () => {}));
    const server = (await capture.read()).spans.filter((s) => op(s) === 'http.server');
    expect(server).toHaveLength(1);
    expect(Object.keys(server[0].attributes)).not.toContain('instance.loaded_ms');
  });
});
