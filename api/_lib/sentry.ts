// The API's Sentry setup and error path (also resolvers' guarded()) (#354). Everything sent is
// scrubbed (scrub.ts, DATA_COLLECTION). Nothing the build's scripts load imports this
// (CLAUDE.md).

import type { IncomingHttpHeaders } from 'node:http';
import * as Sentry from '@sentry/node';
import { DrizzleQueryError } from 'drizzle-orm';
import { scrubText, scrubValue } from './scrub.js';

/** Request headers Sentry may record; every other is left out. */
const REQUEST_HEADERS = ['accept', 'content-type', 'content-length', 'user-agent', 'x-synthetic'];
/** Response headers Sentry may record. */
const RESPONSE_HEADERS = ['content-type', 'content-length', 'cache-control', 'server-timing'];

/**
 * What Sentry may collect, here and in src/instrument.ts. No user, cookies, bodies, query
 * strings, variables, model text, database values or locals; headers by exact name.
 */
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

/** Vercel's health check, about three in four server traces, so dropped before any span. */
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
 * An error event scrubbed (messages, breadcrumbs, listed headers only). Errors not from
 * reportError get their query values removed here alone.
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

const HEADER_ATTRIBUTE = /^http\.(request|response)\.header\.([\s\S]+)$/;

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
 * A failed query (DrizzleQueryError lists values: note, token, IP) becomes its SQL alone, same
 * stack and cause, cause checked too.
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

/** Starts Sentry once per instance, from api/_api.ts's module body. Tests pass their own transport. */
export function initSentry(options: Pick<Sentry.NodeOptions, 'transport'> = {}): void {
  // No CPU profiling: the account can't store profiles, so it only cost cold starts. Claude's
  // client is wrapped (instrumentClaude), as auto-patching misses ESM imports.
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    // Vercel's own: production, preview or development.
    environment: process.env.VERCEL_ENV,
    // Every request: traffic is low, and the ping, the bulk of it, is
    // dropped below. Lowering it later is this number alone.
    tracesSampleRate: 1,
    integrations: [
      Sentry.httpIntegration({ ignoreIncomingRequests: isPing }),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
    ],
    dataCollection: DATA_COLLECTION,
    beforeSend: scrubEvent,
    beforeSendSpan: scrubSpan,
    beforeSendLog: scrubLog,
    ...options,
  });
}

// A synthetic request's own name for itself: the probe's `probe`, the smoke
// test's `smoke`. Anything else is someone's header, not ours to record.
const SYNTHETIC = /^[a-z][a-z0-9-]{0,31}$/;

/** Tags errors, spans and logs from a valid `x-synthetic`, to separate probe and smoke from real visits. */
export function tagSynthetic(headers: IncomingHttpHeaders): void {
  const value = headers['x-synthetic'];
  if (typeof value !== 'string' || !SYNTHETIC.test(value)) return;
  Sentry.setTag('synthetic', value);
  Sentry.setAttribute('synthetic', value);
}

/** Sends unsent data before the instance may freeze on return; api/_api.ts awaits it. */
export async function flushSentry(): Promise<void> {
  await Sentry.flush(2000);
}

/** Claude's client, traced: each call a `gen_ai` span, with no text (DATA_COLLECTION's genAI). */
export const instrumentClaude = <T extends object>(client: T): T => Sentry.instrumentAnthropicAiClient(client);

/** Reports an error and awaits the flush, as a frozen function would lose it; rare and terminal. */
export async function reportError(label: string, err: unknown): Promise<void> {
  const safe = withoutQueryValues(err);
  Sentry.captureException(safe);
  await Sentry.flush(2000);
  console.error(label, safe);
}
