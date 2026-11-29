// The API's Sentry setup and error path (api/graphql.ts, and every
// resolver through guarded() in api/_resolvers/errors.ts), and what it
// sends (#354):
//   - Every request is traced but Vercel's own health check, /_vercel/ping,
//     which was about three in four server traces and is dropped before any
//     span exists. A request from the probe or the smoke test (jbhirsh/ci's
//     shared probe, smoke.yml) says so in `x-synthetic`, which tags it
//     rather than dropping it.
//   - Each phase of a request, each field that does work and each database
//     query is a span of its own (api/_lib/timing.ts, api/_db/client.ts),
//     and Gemini's client is wrapped explicitly (instrumentGemini): Sentry's
//     automatic patching can't reach a module imported before init, as
//     every import is in ESM.
//   - On Vercel (production and previews), every traced request is
//     profiled too (nodeProfilingIntegration): a CPU profile runs while any
//     sampled span is open, and each span links it. Loading the profiler
//     adds about 137 ms to a cold start's `loaded` (about 3 s), over #354's
//     limit of 50 ms; the owner chose real traffic's profiles over it.
//     Anywhere else (development, tests, the build's scripts) it isn't
//     imported. A profiler that fails to load (its native binary, for an
//     unsupported Node or platform) leaves Sentry up without profiling, and
//     says why in a warning. It starts with init, after the function's
//     imports, so module loading (`loaded`) lies outside every profile.
//   - Console warnings and errors go to Sentry as logs, and errors as
//     events, through scrub.ts (addresses, tokens, a failed query's
//     values), and a failed query is reported by its SQL alone
//     (withoutQueryValues).
//   - DATA_COLLECTION keeps personal data out: no user, cookies, bodies or
//     query strings (where an emailed link's token travels), only the
//     headers listed (by exact name: scrubEvent, scrubSpan), GraphQL
//     documents but not their variables, nothing Gemini was asked or
//     answered, no database values and no local
//     variables in stack frames.
//
// Nothing the build's scripts load imports this (CLAUDE.md).

import type { IncomingHttpHeaders } from 'node:http';
import * as Sentry from '@sentry/node';
// A type alone: the profiler itself is imported only on Vercel (profilingOptions).
import type { nodeProfilingIntegration } from '@sentry/profiling-node';
import { DrizzleQueryError } from 'drizzle-orm';
import { scrubText, scrubValue } from './scrub.js';

/** Request headers Sentry may record; every other is left out. */
const REQUEST_HEADERS = ['accept', 'content-type', 'content-length', 'user-agent', 'x-synthetic'];
/** Response headers Sentry may record. */
const RESPONSE_HEADERS = ['content-type', 'content-length', 'cache-control', 'server-timing'];

/** What Sentry may collect, here and in the browser alike (src/instrument.ts). */
export const DATA_COLLECTION: Sentry.NodeOptions['dataCollection'] = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: REQUEST_HEADERS }, response: { allow: RESPONSE_HEADERS } },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: true, variables: false },
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  stackFrameVariables: false,
};

/** Vercel's health check, which reaches the function on every instance and isn't ours to trace. */
export const isPing = (urlPath: string): boolean => urlPath.split('?')[0] === '/_vercel/ping';

/** A log with its message and every attribute through scrubValue, objects and lists included. */
export function scrubLog(log: Sentry.Log): Sentry.Log {
  return {
    ...log,
    message: typeof log.message === 'string' ? scrubText(log.message) : log.message,
    ...(log.attributes ? { attributes: scrubValue(log.attributes) as Record<string, unknown> } : {}),
  };
}

/**
 * An error event with every text that can quote what failed through
 * scrubText: each exception's message, the event's own, each breadcrumb's,
 * and its request's headers cut to the names listed. A failed query's
 * values are gone before this (reportError), but an error captured
 * anywhere else (a limiter's, BoardGameGeek's cause) comes here only.
 */
function scrubEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.message) event.message = scrubText(event.message);
  for (const breadcrumb of event.breadcrumbs ?? []) {
    if (breadcrumb.message) breadcrumb.message = scrubText(breadcrumb.message);
    if (breadcrumb.data) breadcrumb.data = scrubValue(breadcrumb.data) as Record<string, unknown>;
  }
  if (event.request?.headers) event.request.headers = onlyListed(event.request.headers, REQUEST_HEADERS);
  return event;
}

/** Headers by the exact names listed: dataCollection's allow-list matches by substring (`accept` lets `accept-language` in). */
function onlyListed<T>(headers: Record<string, T>, names: readonly string[]): Record<string, T> {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => names.includes(name.toLowerCase())));
}

const HEADER_ATTRIBUTE = /^http\.(request|response)\.header\.(.+)$/;

/** A span with its header attributes cut to the exact names listed, as scrubEvent does an event's. */
function scrubSpan(span: StreamedSpan): StreamedSpan {
  const attributes = Object.entries(span.attributes).filter(([key]) => {
    const [, direction, name] = HEADER_ATTRIBUTE.exec(key) ?? [];
    return !name || (direction === 'request' ? REQUEST_HEADERS : RESPONSE_HEADERS).includes(name.toLowerCase());
  });
  return { ...span, attributes: Object.fromEntries(attributes) };
}

type StreamedSpan = Parameters<NonNullable<Sentry.NodeOptions['beforeSendSpan']>>[0];

/**
 * An error as it may be reported: a failed query (drizzle's
 * DrizzleQueryError, whose message lists the query's values: a note, a
 * session's token, an IP) becomes one saying its SQL alone, with the same
 * stack and cause. Its cause, the database's own error, is looked at too.
 */
function withoutQueryValues(err: unknown): unknown {
  if (!(err instanceof Error)) return err;
  const cause = withoutQueryValues(err.cause);
  if (!(err instanceof DrizzleQueryError)) {
    if (cause !== err.cause) err.cause = cause;
    return err;
  }
  const safe = new Error(`Failed query: ${err.query}`, { cause });
  safe.name = 'DrizzleQueryError';
  safe.stack = `${safe.name}: ${safe.message}${(err.stack ?? '')
    .split(/\n(?= {4}at )/)
    .slice(1)
    .map((frame) => `\n${frame}`)
    .join('')}`;
  return safe;
}

/**
 * What profiling adds to init: on Vercel's production and previews, a
 * profile while any sampled span is open (`trace`: the profiler starts with
 * the first and stops when none is left), with the profiler imported only
 * then; nothing elsewhere.
 * The profiler loads its native binary as it's imported, which throws on a
 * Node or platform it has none for: then there's no profiling, and
 * `unavailable` holds why. `@sentry/profiling-node` stays at
 * `@sentry/node`'s exact version (sentryVersions.test.ts).
 */
/** The deployments profiled: Vercel's own, never development or a test. */
const PROFILED = ['production', 'preview'];

async function profilingOptions(): Promise<
  Pick<Sentry.NodeOptions, 'profileSessionSampleRate' | 'profileLifecycle'> & {
    integrations: Array<ReturnType<typeof nodeProfilingIntegration>>;
    unavailable?: unknown;
  }
> {
  if (!PROFILED.includes(process.env.VERCEL_ENV ?? '')) return { integrations: [] };
  try {
    const profiler = await import('@sentry/profiling-node');
    return {
      profileSessionSampleRate: 1,
      profileLifecycle: 'trace',
      integrations: [profiler.nodeProfilingIntegration()],
    };
  } catch (err) {
    return { integrations: [], unavailable: err };
  }
}

/**
 * Starts Sentry for this function. api/graphql.ts awaits it from its module
 * body, after its imports, so it runs once per instance before any request
 * reaches the handler. Tests pass a transport of their own.
 */
export async function initSentry(options: Pick<Sentry.NodeOptions, 'transport'> = {}): Promise<void> {
  const { integrations: profiling, unavailable, ...profilingRates } = await profilingOptions();
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    // Vercel's own: production, preview or development.
    environment: process.env.VERCEL_ENV,
    // Every request: traffic is low, and the ping, the bulk of it, is
    // dropped below. Lowering it later is this number alone.
    tracesSampleRate: 1,
    ...profilingRates,
    integrations: [
      Sentry.httpIntegration({ ignoreIncomingRequests: isPing }),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
      ...profiling,
    ],
    dataCollection: DATA_COLLECTION,
    beforeSend: scrubEvent,
    beforeSendSpan: scrubSpan,
    beforeSendLog: scrubLog,
    ...options,
  });
  // After init, so consoleLoggingIntegration sends it as a log.
  if (unavailable) console.warn('sentry: profiling is off, as its profiler failed to load', unavailable);
}

// A synthetic request's own name for itself: the probe's `probe`, the smoke
// test's `smoke`. Anything else is someone's header, not ours to record.
const SYNTHETIC = /^[a-z][a-z0-9-]{0,31}$/;

/**
 * Marks the request as synthetic when its `x-synthetic` header names one:
 * a tag on its errors and an attribute on its spans and logs, so real
 * visits can be told from the probe's and the smoke test's.
 */
export function tagSynthetic(headers: IncomingHttpHeaders): void {
  const value = headers['x-synthetic'];
  if (typeof value !== 'string' || !SYNTHETIC.test(value)) return;
  Sentry.setTag('synthetic', value);
  Sentry.setAttribute('synthetic', value);
}

/**
 * Sends what the request left unsent: api/graphql.ts awaits it once the
 * request's pending work is done, as a serverless instance may be frozen
 * as soon as the handler returns, taking buffered spans and logs with it.
 */
export async function flushSentry(): Promise<void> {
  await Sentry.flush(2000);
}

/** Gemini's client, traced: each call a `gen_ai` span, with no text (DATA_COLLECTION's genAI). */
export const instrumentGemini = <T extends object>(client: T): T => Sentry.instrumentGoogleGenAIClient(client);

/**
 * Reports an error and waits for it to be sent. The flush is awaited because
 * a serverless function may be frozen as soon as it answers, taking an
 * unsent event with it; this path is terminal and rare, so the wait is cheap.
 */
export async function reportError(label: string, err: unknown): Promise<void> {
  const safe = withoutQueryValues(err);
  Sentry.captureException(safe);
  await Sentry.flush(2000);
  console.error(label, safe);
}
